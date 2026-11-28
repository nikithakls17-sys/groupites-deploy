const express = require('express');
const User = require('../models/User');
const mongoose = require('mongoose');
const Post = require('../models/Post');
const Interest = require('../models/Interest');
const auth = require('../middleware/auth');
const { requireSetup } = require('../utils/setup');
const { hiddenUserIds } = require('../utils/blocks');
const { roomOf } = require('../utils/groupChat');
const { validate, rules } = require('../middleware/validate');

// "Interested" on posts. Mounted on /api/posts BEFORE routes/postEdits.js,
// so GET /interested here isn't read as GET /:id there.
const router = express.Router();
const HEX_ID = /^[0-9a-f]{24}$/;
const MAX_IDS = 200;

// Loads the post, or sends a 404 and returns null
async function findPost(req, res) {
  const post = mongoose.isValidObjectId(req.params.id)
    ? await Post.findOne({ _id: req.params.id, ...Post.VISIBLE }).select('author closed').lean() // pending posts can't be joined yet
    : null;
  if (!post) {
    res.status(404).json({ message: 'Post not found' });
    return null;
  }
  return post;
}

// { count: how many people are interested, mine: whether I am }
async function stateFor(postId, userId) {
  const [count, mine] = await Promise.all([
    Interest.countDocuments({ post: postId }),
    Interest.exists({ post: postId, user: userId }),
  ]);
  return { count, mine: Boolean(mine) };
}

// GET /api/posts/interested?ids=a,b,c -> { [postId]: { count, mine } } for a page of posts
router.get('/interested', auth, async (req, res) => {
  try {
    const parts = String(req.query.ids || '').split(',').map((id) => id.trim().toLowerCase());
    const ids = [...new Set(parts.filter((id) => HEX_ID.test(id)))];
    if (ids.length > MAX_IDS) {
      return res.status(400).json({ message: `Ask for at most ${MAX_IDS} posts` });
    }
    const objectIds = ids.map((id) => new mongoose.Types.ObjectId(id));
    const [counts, mine] = await Promise.all([
      Interest.aggregate([
        { $match: { post: { $in: objectIds } } },
        { $group: { _id: '$post', count: { $sum: 1 } } },
      ]),
      Interest.find({ post: { $in: objectIds }, user: req.user.id }).select('post').lean(),
    ]);
    const result = Object.fromEntries(ids.map((id) => [id, { count: 0, mine: false }]));
    counts.forEach(({ _id, count }) => {
      result[String(_id)].count = count;
    });
    mine.forEach((row) => {
      result[String(row.post)].mine = true;
    });
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load who is interested' });
  }
});

// PUT /api/posts/:id/interested -> I'm interested (pressing it twice never makes a duplicate)
router.put('/:id/interested', auth, validate(rules.postId), requireSetup, async (req, res) => {
  try {
    const post = await findPost(req, res);
    if (!post) return;
    if (String(post.author) === String(req.user.id)) {
      return res.status(400).json({ message: "You can't be interested in your own post" });
    }
    if (post.closed) {
      return res.status(400).json({ message: 'This post is closed' });
    }
    if (await User.exists({ _id: post.author, demo: true })) {
      return res.status(403).json({ code: 'EXAMPLE_ACCOUNT', message: 'This is an example account, so it can’t get messages or requests. Find a real person to connect with!' });
    }
    try {
      await Interest.updateOne(
        { post: post._id, user: req.user.id },
        { $setOnInsert: { post: post._id, user: req.user.id } },
        { upsert: true }
      );
    } catch (err) {
      if (err.code !== 11000) throw err; // two clicks at once: it was already saved
    }
    // Into the post's group chat, on every device I'm signed in on
    req.app.get('io')?.in(`user:${req.user.id}`).socketsJoin(roomOf(post._id));
        req.app.get('io')?.to(`user:${post.author}`).emit('notify', { type: 'interested' });
    res.json(await stateFor(post._id, req.user.id));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save your interest' });
  }
});

// DELETE /api/posts/:id/interested -> I'm not interested any more
router.delete('/:id/interested', auth, validate(rules.postId), async (req, res) => {
  try {
    const post = await findPost(req, res);
    if (!post) return;
    await Interest.deleteOne({ post: post._id, user: req.user.id });
    // Out of the post's group chat
    req.app.get('io')?.in(`user:${req.user.id}`).socketsLeave(roomOf(post._id));
    res.json(await stateFor(post._id, req.user.id));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not remove your interest' });
  }
});

// GET /api/posts/:id/interested -> { people, total }, only for the person who wrote the post
router.get('/:id/interested', auth, async (req, res) => {
  try {
    const post = await findPost(req, res);
    if (!post) return;
    if (String(post.author) !== String(req.user.id)) {
      return res.status(403).json({ message: 'Only the poster can see who is interested' });
    }
    const hidden = (await hiddenUserIds(req.user.id)).map(String); // people I blocked or who blocked me
    const rows = await Interest.find({ post: post._id })
      .sort({ createdAt: 1 })
      .populate('user', 'name city state')
      .lean();
    const people = rows
      .filter((r) => r.user && !hidden.includes(String(r.user._id)))
      .map((r) => ({
        id: r.user._id,
        name: r.user.name,
        city: r.user.city,
        state: r.user.state,
        since: r.createdAt,
      }));
    res.json({ people, total: people.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load who is interested' });
  }
});

module.exports = router;