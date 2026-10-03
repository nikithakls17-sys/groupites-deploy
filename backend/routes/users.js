const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const auth = require('../middleware/auth');

const router = express.Router();
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /api/users/search?interest=react,piano&location=missouri
router.get('/search', auth, async (req, res) => {
  try {
    const { interest = '', location = '' } = req.query;
    const conditions = [];

    if (mongoose.isValidObjectId(req.user.id)) {
      conditions.push({ _id: { $ne: req.user.id } }); // hide yourself
    }

    // Interest/skill terms: match ANY, in skills or interests
    const terms = interest.split(',').map((t) => t.trim()).filter(Boolean);
    if (terms.length) {
      const regexes = terms.map((t) => new RegExp(escapeRegex(t), 'i'));
      conditions.push({ $or: [{ skills: { $in: regexes } }, { interests: { $in: regexes } }] });
    }

    // Location: match city, state, or country
    // Location: "Warrensburg, Missouri" -> every part must match city, state or country
if (location.trim()) {
  location
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .forEach((part) => {
      const rx = new RegExp(escapeRegex(part), 'i');
      conditions.push({ $or: [{ city: rx }, { state: rx }, { country: rx }] });
    });
}

    const users = await User.find(conditions.length ? { $and: conditions } : {})
      .select('name bio skills interests city state country') // never email/password
      .limit(50)
      .lean();

    res.json(users.map((u) => ({ id: u._id, ...u, _id: undefined })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Search failed' });
  }
});

const PROFILE_FIELDS = 'name email bio skills interests city state country lat lng';
const PUBLIC_FIELDS = 'name bio skills interests city state country'; // what other users can see
const MIN_SKILLS = 3; // matches ProfilePage.jsx

// Trim, drop empties, and dedupe case-insensitively
const cleanTags = (tags) => {
  const seen = new Set();
  return (Array.isArray(tags) ? tags : [])
    .map((t) => String(t).trim())
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()));
};

// GET /api/users/me -> the logged-in user's profile
router.get('/me', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select(PROFILE_FIELDS).lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ id: user._id, ...user, _id: undefined });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load profile' });
  }
});

// Accept a coordinate only if it's a real number in range, else store null
const toCoord = (value, max) => {
  const n = Number(value);
  return value !== null && value !== '' && Number.isFinite(n) && Math.abs(n) <= max ? n : null;
};

// PUT /api/users/me  { name, bio, skills[], interests[], city, state, country, lat, lng }
router.put('/me', auth, async (req, res) => {
  try {
    const { name = '', bio = '', city = '', state = '', country = '' } = req.body;
    let lat = toCoord(req.body.lat, 90);
    let lng = toCoord(req.body.lng, 180);
    if (lat === null || lng === null) lat = lng = null; // half a coordinate is useless
    const skills = cleanTags(req.body.skills);
    const interests = cleanTags(req.body.interests);

    if (String(name).trim().length < 3) {
      return res.status(400).json({ message: 'Name must be at least 3 characters' });
    }
    if (skills.length < MIN_SKILLS) {
      return res.status(400).json({ message: `Add at least ${MIN_SKILLS} skills` });
    }

    // Only these fields are editable here; email/password are never touched
    const user = await User.findByIdAndUpdate(
      req.user.id,
      {
        name: String(name).trim(),
        bio: String(bio).trim(),
        city: String(city).trim(),
        state: String(state).trim(),
        country: String(country).trim(),
        lat,
        lng,
        skills,
        interests,
      },
      { returnDocument: 'after', runValidators: true }
    )
      .select(PROFILE_FIELDS)
      .lean();

    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ id: user._id, ...user, _id: undefined });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save profile' });
  }
});

// GET /api/users/:id -> another user's public profile (no email/password)
router.get('/:id', auth, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'User not found' });
    }
    const user = await User.findById(req.params.id).select(PUBLIC_FIELDS).lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ id: user._id, ...user, _id: undefined });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load profile' });
  }
});

module.exports = router;