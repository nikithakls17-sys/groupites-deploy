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
const CampusEvent = require('../models/CampusEvent');
const { universityOf, campusSpot } = require('../utils/campusEvents');

// The 3D map on Home: open in-person posts as their author's stick figure at the post's spot, and
// people who said "I'm free right now". Privacy: no one's real location ever leaves the server
// (post spots and free spots are moved away first, utils/mapPlaces.js), only people who opted in
// with "I'm free" appear, and blocked people (either way) never see each other.
const router = express.Router();
const RADIUS_MILES = 100;
const MAX_POSTS = 500; // newest first, in the area on screen
const MAX_AUTHORS = 5000;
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

// ?bbox=west,south,east,north (the part of the map on screen) -> the box, or null if it's not a valid box.
// A box wider than the whole world, or across the date line, covers every longitude.
function parseBox(value) {
  if (typeof value !== 'string') return null;
  const n = value.split(',').map(Number);
  if (n.length !== 4 || !n.every(Number.isFinite)) return null;
  const [w, s, e, nth] = n;
  if (s >= nth || s < -90 || nth > 90) return null;
  const allLng = e - w >= 360 || w > e || w < -180 || e > 180;
  return { s, n: nth, w: allLng ? -180 : w, e: allLng ? 180 : e, allLng };
}
const latLngIn = (box, prefix = '') => ({
  [`${prefix}lat`]: { $gte: box.s, $lte: box.n },
  ...(!box.allLng && { [`${prefix}lng`]: { $gte: box.w, $lte: box.e } }),
});
const inBox = (box, p) => p.lat >= box.s && p.lat <= box.n && (box.allLng || (p.lng >= box.w && p.lng <= box.e));
// A little extra around the box: a post stands up to ~1.2 km from its author's city
const grow = (box) => ({ ...box, s: box.s - 0.05, n: box.n + 0.05, w: box.allLng ? -180 : box.w - 0.07, e: box.allLng ? 180 : box.e + 0.07 });

// GET /api/map[?bbox=w,s,e,n] -> { center: { lat, lng }, posts: [...], free: [...], mine: { activity, until } | null }
//   Without bbox: everything within RADIUS_MILES of my city (the first view). With bbox: what's in
//   the part of the map on screen, anywhere in the world (pan to Toronto and Toronto's posts show).
//   posts: { id, category, lat, lng, topic, text, eventDate, spotsLeft, peopleNeededMin, peopleNeededMax,
//            interested, author: { id, name, figure, verified }, isMine }
//   free:  { userId, name, figure, verified, activity, until, lat, lng, isMine }
router.get('/', auth, async (req, res) => {
  try {
    const me = await User.findById(req.user.id).select('lat lng city verified universityDomain').lean();
    if (!me) return res.status(401).json({ message: 'User not found' });
    const box = parseBox(req.query.bbox);
    if (req.query.bbox !== undefined && !box) return res.status(400).json({ message: 'Invalid map area' });
    if (!box && !hasCoords(me)) {
      return res.status(400).json({ code: 'NO_LOCATION', message: 'Add your city on your Profile to see the map around you.' });
    }
    const hidden = await hiddenUserIds(req.user.id);
    const hiddenIds = hidden.map((id) => new mongoose.Types.ObjectId(String(id)));

    // Whose posts can be in view: people whose city is in the area (or near mine on the first view).
    // Posts placed "where I am now" are found by their own spot.
    const area = box ? latLngIn(grow(box)) : boxAround(me, RADIUS_MILES);
    const nearby = await User.find({ ...area, _id: { $nin: hiddenIds } })
      .select('name lat lng figure verified demo')
      .limit(MAX_AUTHORS)
      .lean();
    const people = new Map(nearby.filter((u) => hasCoords(u) && (box || milesBetween(me, u) <= RADIUS_MILES)).map((u) => [String(u._id), u]));

    const open = { closed: { $ne: true }, mode: { $ne: 'online' }, ...Post.VISIBLE };
    const byAuthor = { author: { $in: [...people.values()].map((u) => u._id) } };
    const posts = await Post.find({
      ...open,
      ...(box ? { $or: [byAuthor, { ...latLngIn(box, 'location.'), author: { $nin: hiddenIds } }] } : byAuthor),
    })
      .sort({ createdAt: -1 })
      .limit(MAX_POSTS)
      .select('author category text eventDate peopleNeededMin peopleNeededMax location bubbleTopic createdAt')
      .lean();
    // Authors of posts placed in the area whose own city is elsewhere
    const missing = [...new Set(posts.map((p) => String(p.author)).filter((id) => !people.has(id)))];
    if (missing.length) {
      (await User.find({ _id: { $in: missing } }).select('name lat lng figure verified demo').lean()).forEach((u) => people.set(String(u._id), u));
    }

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
        if (!author) return null;
        const spot = spotOf(p, author);
        if (!spot || (box && !inBox(box, spot))) return null;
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
          author: { id: author._id, name: author.name, figure: author.figure || null, verified: Boolean(author.verified), demo: Boolean(author.demo) },
          isMine: String(author._id) === String(req.user.id),
        };
      })
      .filter(Boolean);

    // "I'm free" people near me, not blocked either way, not expired
    const free = await FreeNow.find({ ...(box ? latLngIn(box) : boxAround(me, RADIUS_MILES)), until: { $gt: new Date() }, user: { $nin: hiddenIds } })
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
        verified: Boolean(f.user.verified), demo: Boolean(f.user.demo),
        activity: f.activity,
        until: f.until,
        lat: round5(f.lat),
        lng: round5(f.lng),
        isMine: String(f.user._id) === String(req.user.id),
      }));
    const mine = freeItems.find((f) => f.isMine) || (await FreeNow.findOne({ user: req.user.id, until: { $gt: new Date() } }).lean());

    // Campus events from my own university's calendar (verified students only), the next 7 days
    const uni = await universityOf(me);
    const campus = uni
      ? (
          await CampusEvent.find({ domain: uni.domain, start: { $lt: new Date(Date.now() + 7 * 24 * 3600e3) }, $or: [{ end: { $gte: new Date() } }, { end: null }] })
            .sort({ start: 1 })
            .limit(100)
            .lean()
        )
          .map((e) => {
            const spot = campusSpot(uni, e);
            if (!spot || (box && !inBox(box, spot))) return null;
            return { id: e._id, title: e.title, start: e.start, end: e.end, allDay: e.allDay, location: e.location, link: e.link, cards: e.cards, timezone: uni.timezone || '', lat: round5(spot.lat), lng: round5(spot.lng) };
          })
          .filter(Boolean)
      : [];

    res.json({
      campus,
      university: uni ? { name: uni.name, short: uni.short || uni.name, timezone: uni.timezone || '' } : null,
      center: hasCoords(me) ? { lat: me.lat, lng: me.lng } : null,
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
