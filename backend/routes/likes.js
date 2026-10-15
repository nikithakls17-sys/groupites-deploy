const express = require('express');
const mongoose = require('mongoose');
const Like = require('../models/Like');
const User = require('../models/User');
const auth = require('../middleware/auth');

const router = express.Router();

// GET /api/likes -> ids of everyone I've liked (so the button shows the right state after a refresh)
router.get('/', auth, async (req, res) => {
  try {
    const likes = await Like.find({ liker: req.user.id }).select('liked').lean();
    res.json(likes.map((l) => String(l.liked)));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load likes' });
  }
});

// POST /api/likes/:userId -> like (safe to call twice, never creates a duplicate)
router.post('/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ message: 'Invalid user id' });
    }
    if (String(userId) === String(req.user.id)) {
      return res.status(400).json({ message: 'You cannot like yourself' });
    }
    if (!(await User.exists({ _id: userId }))) {
      return res.status(404).json({ message: 'User not found' });
    }

    await Like.updateOne(
      { liker: req.user.id, liked: userId },
      { $setOnInsert: { liker: req.user.id, liked: userId } },
      { upsert: true }
    );
    res.json({ liked: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not like user' });
  }
});

// DELETE /api/likes/:userId -> unlike
router.delete('/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ message: 'Invalid user id' });
    }
    await Like.deleteOne({ liker: req.user.id, liked: userId });
    res.json({ liked: false });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not unlike user' });
  }
});

module.exports = router;
