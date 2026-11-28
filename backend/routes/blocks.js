const express = require('express');
const mongoose = require('mongoose');
const Block = require('../models/Block');
const User = require('../models/User');
const Connection = require('../models/Connection');
const auth = require('../middleware/auth');
const { validate, rules } = require('../middleware/validate');

const router = express.Router();

// GET /api/blocks -> people I've blocked, newest first: [{ id, name, avatar }]
router.get('/', auth, async (req, res) => {
  try {
    const blocks = await Block.find({ blocker: req.user.id })
      .sort({ createdAt: -1 })
      .populate('blocked', 'name avatar')
      .lean();
    res.json(
      blocks
        .filter((b) => b.blocked) // skip accounts that were deleted
        .map((b) => ({ id: b.blocked._id, name: b.blocked.name, avatar: b.blocked.avatar }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load blocked users' });
  }
});

// POST /api/blocks/:userId -> block (safe to call twice)
router.post('/:userId', auth, validate(rules.userId), async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ message: 'Invalid user id' });
    }
    if (String(userId) === String(req.user.id)) {
      return res.status(400).json({ message: 'You cannot block yourself' });
    }
    if (!(await User.exists({ _id: userId }))) {
      return res.status(404).json({ message: 'User not found' });
    }
    await Block.updateOne(
      { blocker: req.user.id, blocked: userId },
      { $setOnInsert: { blocker: req.user.id, blocked: userId } },
      { upsert: true }
    );
    // Blocking also ends a connection or a waiting request between the two
    await Connection.deleteOne({ pair: Connection.pairKey(req.user.id, userId) });
    res.json({ blocked: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not block user' });
  }
});

// DELETE /api/blocks/:userId -> unblock
router.delete('/:userId', auth, validate(rules.userId), async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ message: 'Invalid user id' });
    }
    await Block.deleteOne({ blocker: req.user.id, blocked: userId });
    res.json({ blocked: false });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not unblock user' });
  }
});

module.exports = router;
