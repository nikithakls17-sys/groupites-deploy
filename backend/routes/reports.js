const express = require('express');
const mongoose = require('mongoose');
const Report = require('../models/Report');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { validate, rules } = require('../middleware/validate');

const router = express.Router();
const { REASONS } = Report;
const MAX_DETAILS = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// POST /api/reports/:userId  { reason, details? }
router.post('/:userId', auth, validate(rules.report), async (req, res) => {
  try {
    const { userId } = req.params;
    const reason = req.body.reason;
    const details = typeof req.body.details === 'string' ? req.body.details.trim() : '';

    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ message: 'Invalid user id' });
    }
    if (String(userId) === String(req.user.id)) {
      return res.status(400).json({ message: 'You cannot report yourself' });
    }
    if (!REASONS.includes(reason)) {
      return res.status(400).json({ message: 'Choose a reason for the report' });
    }
    if (details.length > MAX_DETAILS) {
      return res.status(400).json({ message: `Details can be at most ${MAX_DETAILS} characters` });
    }
    if (!(await User.exists({ _id: userId }))) {
      return res.status(404).json({ message: 'User not found' });
    }

    // One report per person per day is enough; a repeat just says it's already in
    const recent = await Report.exists({
      reporter: req.user.id,
      reported: userId,
      createdAt: { $gt: new Date(Date.now() - DAY_MS) },
    });
    if (recent) return res.json({ message: 'You already reported this person. We’ll take a look.' });

    await Report.create({ reporter: req.user.id, reported: userId, reason, details });
    res.status(201).json({ message: 'Thanks for reporting. We’ll take a look.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not send the report' });
  }
});

module.exports = router;
