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

const PROFILE_FIELDS = 'name email bio skills interests city state country';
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

// PUT /api/users/me  { name, bio, skills[], interests[], city, state, country }
router.put('/me', auth, async (req, res) => {
  try {
    const { name = '', bio = '', city = '', state = '', country = '' } = req.body;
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

module.exports = router;