const express = require('express');
const GroupMessage = require('../models/GroupMessage');
const auth = require('../middleware/auth');
const { requireSetup } = require('../utils/setup');
const { roomOf, findChatPost } = require('../utils/groupChat');

// Group chat on a post. Mounted on /api/posts BEFORE routes/postEdits.js.
const router = express.Router();
const MAX_TEXT = 2000;
const HISTORY_LIMIT = 100; // the newest messages loaded when a chat opens

const toMessage = (m) => ({
  id: m._id,
  post: m.post,
  text: m.text,
  createdAt: m.createdAt,
  sender: m.sender && { id: m.sender._id, name: m.sender.name },
});

const NOT_A_MEMBER = { message: 'Only the poster and the people who are interested can use this chat' };
const POST_CLOSED = { message: 'This post is closed, so no new messages can be sent' };

// GET /api/posts/:id/chat -> { messages: [oldest first], closed, isAuthor }
router.get('/:id/chat', auth, async (req, res) => {
  try {
    const post = await findChatPost(req.params.id, req.user.id);
    if (!post) return res.status(403).json(NOT_A_MEMBER);

    const newest = await GroupMessage.find({ post: req.params.id })
      .sort({ createdAt: -1 })
      .limit(HISTORY_LIMIT)
      .populate('sender', 'name')
      .lean();
    res.json({
      messages: newest.reverse().map(toMessage),
      closed: Boolean(post.closed),
      isAuthor: String(post.author) === String(req.user.id),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load the chat' });
  }
});

// POST /api/posts/:id/chat  { text } -> saves the message and sends it live to everyone in the room
router.post('/:id/chat', auth, requireSetup, async (req, res) => {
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
    await created.populate('sender', 'name');
    const message = toMessage(created);
    req.app.get('io')?.to(roomOf(req.params.id)).emit('group:message', message);
    res.status(201).json(message);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not send your message' });
  }
});

module.exports = router;
