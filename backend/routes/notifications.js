const express = require('express');
const Message = require('../models/Message');
const Like = require('../models/Like');
const Seen = require('../models/Seen');
const auth = require('../middleware/auth');
const { hiddenUserIds } = require('../utils/blocks');

const router = express.Router();

// GET /api/notifications -> { messages, matches }
//   messages: messages sent to me that I haven't read
//   matches:  likes I received since I last opened the Matches page
router.get('/', auth, async (req, res) => {
  try {
    const me = req.user.id;
    const hidden = await hiddenUserIds(me); // people I blocked or who blocked me

    // Only messages that have a readAt field set to null are unread: older messages have no field, so they count as read
    const messages = await Message.countDocuments({
      recipient: me,
      sender: { $nin: hidden },
      readAt: { $exists: true, $eq: null },
    });

    // First time ever: start counting from now, so old likes don't show up as new
    const seen = await Seen.findOneAndUpdate(
      { user: me },
      { $setOnInsert: { matchesSeenAt: new Date() } },
      { upsert: true, returnDocument: 'after' }
    ).lean();
    const matches = await Like.countDocuments({
      liked: me,
      liker: { $nin: hidden },
      createdAt: { $gt: seen.matchesSeenAt },
    });

    res.json({ messages, matches });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load notifications' });
  }
});

// POST /api/notifications/seen  { kind: 'matches' } -> I've looked at them, clear the badge
router.post('/seen', auth, async (req, res) => {
  try {
    if (req.body?.kind !== 'matches') {
      return res.status(400).json({ message: 'Unknown kind' });
    }
    await Seen.updateOne({ user: req.user.id }, { $set: { matchesSeenAt: new Date() } }, { upsert: true });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save' });
  }
});

module.exports = router;