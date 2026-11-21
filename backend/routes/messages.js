const express = require('express');
const mongoose = require('mongoose');
const Message = require('../models/Message');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { requireSetup } = require('../utils/setup');
const { hiddenUserIds, isBlockedBetween } = require('../utils/blocks');
const { validate, rules } = require('../middleware/validate');

const router = express.Router();
const PAGE_SIZE = 50; // default page when ?limit is used
const MAX_PAGE = 100;

// POST /api/messages  { recipientId, text }  -> saved message
// (Nikitha's frontend sends recipientId; plain "recipient" is accepted too)
router.post('/', auth, validate(rules.directMessage), requireSetup, async (req, res) => {
  try {
    const recipientId = req.body.recipientId || req.body.recipient;
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';

    if (!mongoose.isValidObjectId(recipientId)) {
      return res.status(400).json({ message: 'Invalid recipient' });
    }
    if (String(recipientId) === String(req.user.id)) {
      return res.status(400).json({ message: 'You cannot message yourself' });
    }
    if (!text) {
      return res.status(400).json({ message: 'Message text is required' });
    }
    if (text.length > 2000) {
      return res.status(400).json({ message: 'Message must be at most 2000 characters' });
    }
    if (!(await User.exists({ _id: recipientId }))) {
      return res.status(404).json({ message: 'Recipient not found' });
    }
    if (await isBlockedBetween(req.user.id, recipientId)) {
      return res.status(403).json({ message: 'You can’t message this person.' });
    }

    const msg = await Message.create({ sender: req.user.id, recipient: recipientId, text });

    // Real-time: push to both people (the sender too, so their other tabs update)
    const io = req.app.get('io');
    if (io) {
      const payload = msg.toJSON();
      io.to(`user:${recipientId}`).to(`user:${req.user.id}`).emit('message:new', payload);
    }

    res.status(201).json(msg);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not send message' });
  }
});

// GET /api/messages/conversations -> one entry per person I've talked to, newest first
// (with their picture, and how many of their messages I haven't read yet)
router.get('/conversations', auth, async (req, res) => {
  try {
    const me = new mongoose.Types.ObjectId(req.user.id);
    const hidden = (await hiddenUserIds(req.user.id)).map((id) => new mongoose.Types.ObjectId(id));
    const rows = await Message.aggregate([
      {
        $match: {
          $or: [
            { sender: me, recipient: { $nin: hidden } },
            { recipient: me, sender: { $nin: hidden } },
          ],
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: { $cond: [{ $eq: ['$sender', me] }, '$recipient', '$sender'] },
          lastMessage: { $first: '$text' },
          lastCreatedAt: { $first: '$createdAt' },
          // Their messages to me that I haven't read. Only readAt = null is unread:
          // older messages have no readAt at all and count as read (same rule as the badges).
          unread: {
            $sum: {
              $cond: [{ $and: [{ $eq: ['$recipient', me] }, { $eq: [{ $type: '$readAt' }, 'null'] }] }, 1, 0],
            },
          },
        },
      },
      { $sort: { lastCreatedAt: -1 } },
    ]);

    const users = await User.find({ _id: { $in: rows.map((r) => r._id) } })
      .select('name avatar') // never email/password
      .lean();
    const byId = Object.fromEntries(users.map((u) => [String(u._id), u]));

    res.json(
      rows.map((r) => ({
        userId: r._id,
        name: byId[String(r._id)]?.name || 'Unknown',
        avatar: byId[String(r._id)]?.avatar || null,
        lastMessage: r.lastMessage,
        lastCreatedAt: r.lastCreatedAt,
        unread: r.unread,
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load conversations' });
  }
});

// GET /api/messages/:otherUserId
//   Without ?limit: all messages between me and that user, oldest first, as a plain array (old behaviour).
//   With ?limit=50 [&before=<message id>]: { messages: [oldest first], hasMore } - the newest page,
//   or the page just older than the message in "before".
router.get('/:otherUserId', auth, async (req, res) => {
  try {
    const { otherUserId } = req.params;
    if (!mongoose.isValidObjectId(otherUserId)) {
      return res.status(400).json({ message: 'Invalid user id' });
    }

    const query = {
      $or: [
        { sender: req.user.id, recipient: otherUserId },
        { sender: otherUserId, recipient: req.user.id },
      ],
    };

    if (req.query.limit === undefined) {
      const all = await Message.find(query).sort({ createdAt: 1 }).lean();
      return res.json(all);
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || PAGE_SIZE, 1), MAX_PAGE);
    if (req.query.before !== undefined) {
      if (!mongoose.isValidObjectId(req.query.before)) {
        return res.status(400).json({ message: 'Invalid "before" value' });
      }
      query._id = { $lt: req.query.before };
    }

    // One extra row tells us whether there are still older messages
    const rows = await Message.find(query)
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean();

    res.json({ messages: rows.slice(0, limit).reverse(), hasMore: rows.length > limit });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load messages' });
  }
});

// POST /api/messages/:otherUserId/read -> mark everything they sent me as read
router.post('/:otherUserId/read', auth, validate(rules.otherUser), async (req, res) => {
  try {
    const { otherUserId } = req.params;
    if (!mongoose.isValidObjectId(otherUserId)) {
      return res.status(400).json({ message: 'Invalid user id' });
    }
    await Message.updateMany(
      { sender: otherUserId, recipient: req.user.id, readAt: { $exists: true, $eq: null } },
      { $set: { readAt: new Date() } }
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not mark messages as read' });
  }
});

module.exports = router;
