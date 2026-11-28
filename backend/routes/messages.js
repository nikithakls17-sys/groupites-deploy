const express = require('express');
const mongoose = require('mongoose');
const Message = require('../models/Message');
const User = require('../models/User');
const Post = require('../models/Post');
const GroupMessage = require('../models/GroupMessage');
const ChatRead = require('../models/ChatRead');
const { chatPostIdsOf } = require('../utils/groupChat');
const { VISIBLE } = Post;
const auth = require('../middleware/auth');
const { requireSetup } = require('../utils/setup');
const { hiddenUserIds, isBlockedBetween } = require('../utils/blocks');
const { canMessage } = require('../utils/connections');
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
    const recipient = await User.findById(recipientId).select('demo').lean();
    if (!recipient) {
      return res.status(404).json({ message: 'Recipient not found' });
    }
    if (recipient.demo) return res.status(403).json({ code: 'EXAMPLE_ACCOUNT', message: 'This is an example account, so it can’t get messages or requests. Find a real person to connect with!' });
    if (await isBlockedBetween(req.user.id, recipientId)) {
      return res.status(403).json({ message: 'You can’t message this person.' });
    }
    // Only connections, or people in the same post's group chat
    if (!(await canMessage(req.user.id, recipientId))) {
      return res.status(403).json({ code: 'NOT_CONNECTED', message: 'Connect with this person first to send them a message.' });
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
      .select('name avatar figure verified') // never email/password
      .lean();
    const byId = Object.fromEntries(users.map((u) => [String(u._id), u]));

    res.json(
      rows.map((r) => ({
        userId: r._id,
        name: byId[String(r._id)]?.name || 'Unknown',
        avatar: byId[String(r._id)]?.avatar || null,
        figure: byId[String(r._id)]?.figure || null,
        verified: Boolean(byId[String(r._id)]?.verified),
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

// GET /api/messages/groups -> the post group chats I'm in (as poster or Interested), latest activity first:
//   [{ postId, category, title, closed, lastMessage, lastSender, lastCreatedAt, unread }]
// unread = messages from others after my read mark (utils/chatReads.js). Must stay above /:otherUserId.
router.get('/groups', auth, async (req, res) => {
  try {
    const me = req.user.id;
    const hidden = await hiddenUserIds(me);
    const ids = (await chatPostIdsOf(me)).map((id) => new mongoose.Types.ObjectId(id));
    const posts = await Post.find({ _id: { $in: ids }, author: { $nin: hidden }, ...VISIBLE })
      .select('category text closed createdAt')
      .lean();
    if (!posts.length) return res.json([]);
    const postIds = posts.map((p) => p._id);
    const [last, reads] = await Promise.all([
      GroupMessage.aggregate([
        { $match: { post: { $in: postIds } } },
        { $sort: { _id: -1 } },
        { $group: { _id: '$post', text: { $first: '$text' }, sender: { $first: '$sender' }, createdAt: { $first: '$createdAt' } } },
      ]),
      ChatRead.find({ user: me, post: { $in: postIds } }).select('post lastRead').lean(),
    ]);
    const lastBy = Object.fromEntries(last.map((l) => [String(l._id), l]));
    const readBy = Object.fromEntries(reads.map((r) => [String(r.post), r.lastRead]));
    const senders = await User.find({ _id: { $in: last.map((l) => l.sender) } }).select('name').lean();
    const nameOf = Object.fromEntries(senders.map((u) => [String(u._id), u.name]));
    const unreadCounts = await Promise.all(
      posts.map((p) =>
        GroupMessage.countDocuments({
          post: p._id,
          sender: { $ne: me },
          ...(readBy[String(p._id)] && { _id: { $gt: readBy[String(p._id)] } }),
        })
      )
    );
    const rows = posts.map((p, i) => {
      const l = lastBy[String(p._id)];
      return {
        postId: p._id,
        category: p.category,
        title: (p.text || '').trim().slice(0, 60) || `${p.category} post`,
        closed: Boolean(p.closed),
        lastMessage: l?.text || '',
        lastSender: l ? nameOf[String(l.sender)] || 'Someone' : '',
        lastCreatedAt: l?.createdAt || p.createdAt,
        unread: unreadCounts[i],
      };
    });
    rows.sort((a, b) => new Date(b.lastCreatedAt) - new Date(a.lastCreatedAt));
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load group chats' });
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
