const express = require('express');
const mongoose = require('mongoose');
const Post = require('../models/Post');
const User = require('../models/User');
const Interest = require('../models/Interest');
const FreeNow = require('../models/FreeNow');
const auth = require('../middleware/auth');
const { validate, rules } = require('../middleware/validate');
const { hiddenUserIds } = require('../utils/blocks');
const { hasCoords, milesBetween } = require('../utils/distance');
const { spotOf, freeSpot, topicFromText } = require('../utils/mapPlaces');

// The 3D map on Home: open in-person posts as their author's stick figure at the post's spot, and
// people who said "I'm free right now". Privacy: no one's real location ever leaves the server
// (post spots and free spots are moved away first, utils/mapPlaces.js), only people who opted in
// with "I'm free" appear, and blocked people (either way) never see each other.
const router = express.Router();
const RADIUS_MILES = 100;
const MAX_POSTS = 300;
const MAX_FREE = 200;
const MILES_PER_DEGREE = 69.1;
const HOUR_MS = 60 * 60 * 1000;
const { ACTIVITIES } = FreeNow;

const round5 = (n) => Math.round(n * 1e5) / 1e5; // ~1 m: enough for a map, no more

// A cheap box around a point before the exact distance check
function boxAround(p, miles) {
  const dLat = miles / MILES_PER_DEGREE;
  const dLng = miles / (MILES_PER_DEGREE * Math.cos((p.lat * Math.PI) / 180));
  return { lat: { $gte: p.lat - dLat, $lte: p.lat + dLat }, lng: { $gte: p.lng - dLng, $lte: p.lng + dLng } };
}

// GET /api/map -> { center: { lat, lng }, posts: [...], free: [...], mine: { activity, until } | null }
//   posts: { id, category, lat, lng, topic, text, eventDate, spotsLeft, peopleNeededMin, peopleNeededMax,
//            interested, author: { id, name, figure, verified }, isMine }
//   free:  { userId, name, figure, verified, activity, until, lat, lng, isMine }
router.get('/', auth, async (req, res) => {
  try {
    const me = await User.findById(req.user.id).select('lat lng city').lean();
    if (!me) return res.status(401).json({ message: 'User not found' });
    if (!hasCoords(me)) {
      return res.status(400).json({ code: 'NO_LOCATION', message: 'Add your city on your Profile to see the map around you.' });
    }
    const hidden = await hiddenUserIds(req.user.id);
    const hiddenIds = hidden.map((id) => new mongoose.Types.ObjectId(String(id)));

    // People whose city is near mine (their posts stand near their city unless placed elsewhere)
    const nearby = await User.find({ ...boxAround(me, RADIUS_MILES), _id: { $nin: hiddenIds } })
      .select('name lat lng figure verified')
      .lean();
    const people = new Map(nearby.filter((u) => hasCoords(u) && milesBetween(me, u) <= RADIUS_MILES).map((u) => [String(u._id), u]));

    const posts = await Post.find({
      author: { $in: [...people.values()].map((u) => u._id) },
      closed: { $ne: true },
      mode: { $ne: 'online' },
      ...Post.VISIBLE,
    })
      .sort({ createdAt: -1 })
      .limit(MAX_POSTS)
      .select('author category text eventDate peopleNeededMin peopleNeededMax location bubbleTopic createdAt')
      .lean();

    const counts = await Interest.aggregate([
      { $match: { post: { $in: posts.map((p) => p._id) }, user: { $nin: hiddenIds } } },
      { $group: { _id: '$post', n: { $sum: 1 } } },
    ]);
    const interestedBy = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));

    const now = Date.now();
    const postItems = posts
      .filter((p) => !p.eventDate || new Date(p.eventDate).getTime() > now - 3 * HOUR_MS) // not long over
      .map((p) => {
        const author = people.get(String(p.author));
        const spot = spotOf(p, author);
        if (!spot) return null;
        const interested = interestedBy[String(p._id)] || 0;
        const wanted = p.peopleNeededMax ?? p.peopleNeededMin;
        return {
          id: p._id,
          category: p.category,
          lat: round5(spot.lat),
          lng: round5(spot.lng),
          topic: p.bubbleTopic || topicFromText(p),
          text: String(p.text || '').slice(0, 200),
          eventDate: p.eventDate || null,
          peopleNeededMin: p.peopleNeededMin ?? null,
          peopleNeededMax: p.peopleNeededMax ?? null,
          interested,
          spotsLeft: wanted != null ? Math.max(wanted - interested, 0) : null,
          author: { id: author._id, name: author.name, figure: author.figure || null, verified: Boolean(author.verified) },
          isMine: String(author._id) === String(req.user.id),
        };
      })
      .filter(Boolean);

    // "I'm free" people near me, not blocked either way, not expired
    const free = await FreeNow.find({ ...boxAround(me, RADIUS_MILES), until: { $gt: new Date() }, user: { $nin: hiddenIds } })
      .sort({ until: 1 })
      .limit(MAX_FREE)
      .populate('user', 'name figure verified')
      .lean();
    const freeItems = free
      .filter((f) => f.user)
      .map((f) => ({
        userId: f.user._id,
        name: f.user.name,
        figure: f.user.figure || null,
        verified: Boolean(f.user.verified),
        activity: f.activity,
        until: f.until,
        lat: round5(f.lat),
        lng: round5(f.lng),
        isMine: String(f.user._id) === String(req.user.id),
      }));
    const mine = freeItems.find((f) => f.isMine) || (await FreeNow.findOne({ user: req.user.id, until: { $gt: new Date() } }).lean());

    res.json({
      center: { lat: me.lat, lng: me.lng },
      posts: postItems,
      free: freeItems,
      mine: mine ? { activity: mine.activity, until: mine.until } : null,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load the map' });
  }
});

// POST /api/map/free  { activity, hours: 1-4, lat?, lng? } -> { activity, until }
// lat/lng = where I am (from the browser); without them, my city. Stored ~200 m away from it.
router.post('/free', auth, validate(rules.freeNow), async (req, res) => {
  try {
    const activity = String(req.body.activity || '').toLowerCase();
    if (!ACTIVITIES.includes(activity)) return res.status(400).json({ message: `Pick one of: ${ACTIVITIES.join(', ')}` });
    const hours = Number(req.body.hours);
    if (!Number.isInteger(hours) || hours < 1 || hours > 4) return res.status(400).json({ message: 'Pick 1 to 4 hours' });
    const me = await User.findById(req.user.id).select('lat lng').lean();
    const given = { lat: Number(req.body.lat), lng: Number(req.body.lng) };
    const sharedSpot = req.body.lat != null && req.body.lng != null && hasCoords(given) && Number.isFinite(given.lat) && Number.isFinite(given.lng);
    const here = sharedSpot ? given : hasCoords(me) ? { lat: me.lat, lng: me.lng } : null;
    if (!here) return res.status(400).json({ code: 'NO_LOCATION', message: 'Share your location or add your city on your Profile first.' });
    const spot = freeSpot(here);
    const until = new Date(Date.now() + hours * HOUR_MS);
    await FreeNow.findOneAndUpdate(
      { user: req.user.id },
      { user: req.user.id, activity, until, lat: spot.lat, lng: spot.lng },
      { upsert: true }
    );
    res.status(201).json({ activity, until });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not show you as free' });
  }
});

// DELETE /api/map/free -> I'm not free any more: my figure leaves the map
router.delete('/free', auth, async (req, res) => {
  try {
    await FreeNow.deleteOne({ user: req.user.id });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not turn it off' });
  }
});

module.exports = router;
module.exports.RADIUS_MILES = RADIUS_MILES;
