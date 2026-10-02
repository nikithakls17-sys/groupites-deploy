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

module.exports = router;