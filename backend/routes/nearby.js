const express = require('express');
const Post = require('../models/Post');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { hiddenUserIds } = require('../utils/blocks');
const { milesBetween, hasCoords } = require('../utils/distance');
const { thumbnailOf } = require('../utils/cloudinary');

// The "Happening near you" map on Home: open, in-person posts by people whose city is within
// RADIUS_MILES of mine, one pin per city. Only city centres are stored (never where anyone
// actually is), so a pin is a city. Kept light: only nearby people are read, then at most
// MAX_POSTS of their newest posts.
const router = express.Router();
const { CATEGORIES } = Post;

const RADIUS_MILES = 100;
const MAX_POSTS = 50;
const SNIPPET_CHARS = 140;
const MILES_PER_DEGREE = 69.1; // of latitude; a degree of longitude shrinks towards the poles

const round2 = (n) => Math.round(n * 100) / 100;
const placeKey = (u) => [u.city, u.state, u.country].map((s) => (s || '').trim().toLowerCase()).join('|');

// GET /api/nearby?category=Tech -> { center: { city, state, lat, lng }, radiusMiles, category,
//   categories: { Tech: 3, ... },
//   places: [{ city, state, lat, lng, milesAway, posts: [{ id, category, snippet, createdAt, picture, author: { id, name } }] }] }
// category (optional) keeps only that card's posts. categories counts every open nearby post per card,
// whatever the filter, for the map's filter buttons.
// Nearest place first, newest post first within a place. 400 NO_LOCATION when I haven't set a city.
router.get('/', auth, async (req, res) => {
  try {
    const category = req.query.category || '';
    if (category && !CATEGORIES.includes(category)) {
      return res.status(400).json({ message: 'Unknown category' });
    }
    const me = await User.findById(req.user.id).select('city state lat lng').lean();
    if (!me) return res.status(401).json({ message: 'User not found' });
    if (!hasCoords(me)) {
      return res.status(400).json({ code: 'NO_LOCATION', message: 'Add your city on your Profile to see posts near you.' });
    }

    // A box around my city first (cheap: the lat/lng index), then the exact distance.
    // Near the poles or the date line the longitude box would wrap, so it's skipped there.
    const dLat = RADIUS_MILES / MILES_PER_DEGREE;
    const dLng = RADIUS_MILES / (MILES_PER_DEGREE * Math.cos((me.lat * Math.PI) / 180));
    const box = { lat: { $gte: me.lat - dLat, $lte: me.lat + dLat } };
    if (me.lng - dLng >= -180 && me.lng + dLng <= 180) box.lng = { $gte: me.lng - dLng, $lte: me.lng + dLng };

    const hidden = await hiddenUserIds(req.user.id);
    const candidates = await User.find({ ...box, _id: { $nin: hidden } })
      .select('name city state country lat lng')
      .lean();
    const people = new Map(
      candidates.filter((u) => hasCoords(u) && milesBetween(me, u) <= RADIUS_MILES).map((u) => [String(u._id), u])
    );

    const openNearby = {
      author: { $in: [...people.values()].map((u) => u._id) }, // ObjectIds: aggregate doesn't convert strings
      closed: { $ne: true },
      mode: { $ne: 'online' }, // online posts have no place on a map
      ...Post.VISIBLE, // not posts held back by content moderation
    };
    const [counts, posts] = await Promise.all([
      Post.aggregate([{ $match: openNearby }, { $group: { _id: '$category', count: { $sum: 1 } } }]),
      Post.find(category ? { ...openNearby, category } : openNearby)
        .sort({ createdAt: -1 })
        .limit(MAX_POSTS)
        .select('author category text images createdAt')
        .lean(),
    ]);

    // One place per city name: the same city can be stored with slightly different coordinates
    const places = new Map();
    posts.forEach((p) => {
      const author = people.get(String(p.author));
      const key = placeKey(author);
      if (!places.has(key)) places.set(key, { city: author.city, state: author.state, coords: [], posts: [] });
      const place = places.get(key);
      place.coords.push(author);
      place.posts.push({
        id: p._id,
        category: p.category,
        snippet: (p.text || '').length > SNIPPET_CHARS ? `${p.text.slice(0, SNIPPET_CHARS)}…` : p.text || '',
        createdAt: p.createdAt,
        picture: thumbnailOf(p.images),
        author: { id: author._id, name: author.name },
      });
    });

    const result = [...places.values()].map(({ coords, ...place }) => {
      const lat = coords.reduce((sum, c) => sum + c.lat, 0) / coords.length;
      const lng = coords.reduce((sum, c) => sum + c.lng, 0) / coords.length;
      return { ...place, lat: round2(lat), lng: round2(lng), milesAway: Math.round(milesBetween(me, { lat, lng })) };
    });
    result.sort((a, b) => a.milesAway - b.milesAway);

    res.json({
      center: { city: me.city, state: me.state, lat: round2(me.lat), lng: round2(me.lng) },
      radiusMiles: RADIUS_MILES,
      category,
      // Busiest card first, so the answer has the same order every time
      categories: Object.fromEntries(
        counts.sort((a, b) => b.count - a.count || a._id.localeCompare(b._id)).map((c) => [c._id, c.count])
      ),
      places: result,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load posts near you' });
  }
});

module.exports = router;
