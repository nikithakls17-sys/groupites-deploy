const express = require('express');
const mongoose = require('mongoose');
const GroupMessage = require('../models/GroupMessage');
const auth = require('../middleware/auth');
const { requireSetup } = require('../utils/setup');
const { roomOf, findChatPost } = require('../utils/groupChat');
const { validate, rules } = require('../middleware/validate');
const { readsFor } = require('../utils/chatReads');

// Group chat on a post. Mounted on /api/posts BEFORE routes/postEdits.js.
const router = express.Router();
const MAX_TEXT = 2000;
const PAGE_SIZE = 50; // messages per page: the newest when a chat opens, then older ones on "Load earlier"

const toMessage = (m) => ({
  id: m._id,
  post: m.post,
  text: m.text,
  createdAt: m.createdAt,
  sender: m.sender && { id: m.sender._id, name: m.sender.name, figure: m.sender.figure || null, verified: Boolean(m.sender.verified), demo: Boolean(m.sender.demo) },
});

const NOT_A_MEMBER = { message: 'Only the poster and the people who are interested can use this chat' };
const POST_CLOSED = { message: 'This post is closed, so no new messages can be sent' };

// GET /api/posts/:id/chat?before=<message id>
//   -> { messages: [oldest first], hasMore, closed, isAuthor, reads: [{ user: { id, name }, lastRead }] }
// reads = how far each member has read, for "Seen by" (utils/chatReads.js)
// Without "before" it returns the newest PAGE_SIZE messages; with it, the PAGE_SIZE just older than that message.
router.get('/:id/chat', auth, async (req, res) => {
  try {
    const post = await findChatPost(req.params.id, req.user.id);
    if (!post) return res.status(403).json(NOT_A_MEMBER);

    const query = { post: req.params.id };
    if (req.query.before !== undefined) {
      if (!mongoose.isValidObjectId(req.query.before)) {
        return res.status(400).json({ message: 'Invalid "before" value' });
      }
      query._id = { $lt: req.query.before };
    }

    // One extra row tells us whether there are still older messages
    const rows = await GroupMessage.find(query)
      .sort({ _id: -1 })
      .limit(PAGE_SIZE + 1)
      .populate('sender', 'name figure verified demo')
      .lean();
    const hasMore = rows.length > PAGE_SIZE;

    res.json({
      messages: rows.slice(0, PAGE_SIZE).reverse().map(toMessage),
      hasMore,
      closed: Boolean(post.closed),
      isAuthor: String(post.author) === String(req.user.id),
      reads: await readsFor(post),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load the chat' });
  }
});

// POST /api/posts/:id/chat  { text } -> saves the message and sends it live to everyone in the room
router.post('/:id/chat', auth, validate(rules.groupMessage), requireSetup, async (req, res) => {
  try {
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    if (!text) return res.status(400).json({ message: 'Write a message first' });
    if (text.length > MAX_TEXT) {
      return res.status(400).json({ message: `Messages can be at most ${MAX_TEXT} characters` });
    }
    const post = await findChatPost(req.params.id, req.user.id);
    if (!post) return res.status(403).json(NOT_A_MEMBER);
    if (post.closed) return res.status(403).json(POST_CLOSED);

    const created = await GroupMessage.create({ post: req.params.id, sender: req.user.id, text });
    await created.populate('sender', 'name figure verified demo');
    const message = toMessage(created);
    req.app.get('io')?.to(roomOf(req.params.id)).emit('group:message', message);
    res.status(201).json(message);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not send your message' });
  }
});

module.exports = router;