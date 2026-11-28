const express = require('express');
const mongoose = require('mongoose');
const Post = require('../models/Post');
const CategoryCount = require('../models/CategoryCount');
const { notifyNewPostLater } = require('../utils/notify');
const auth = require('../middleware/auth');
const { requireAdmin } = require('../utils/admin');
const { validate, rules } = require('../middleware/validate');

// Admin page: posts content moderation held as "pending" (or rejected), with Approve / Reject.
// Admins only (utils/admin.js).
const router = express.Router();
const LIST_SIZE = 100;

const toReview = (p) => ({
  id: p._id,
  category: p.category,
  text: p.text,
  images: p.images,
  mode: p.mode || 'in-person',
  status: p.status,
  reason: p.moderation?.reason || '',
  checkedBy: p.moderation?.by || '',
  createdAt: p.createdAt,
  author: p.author && { id: p.author._id, name: p.author.name, email: p.author.email, verified: Boolean(p.author.verified) },
});

// GET /api/admin/posts?status=pending|rejected -> { posts }, oldest first so nothing waits forever
router.get('/posts', auth, requireAdmin, async (req, res) => {
  try {
    const status = req.query.status === 'rejected' ? 'rejected' : 'pending';
    const posts = await Post.find({ status })
      .sort({ createdAt: status === 'pending' ? 1 : -1 })
      .limit(LIST_SIZE)
      .populate('author', 'name email verified')
      .lean();
    res.json({ posts: posts.map(toReview) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load posts to review' });
  }
});

async function loadPost(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(400).json({ message: 'Invalid post id' });
    return null;
  }
  const post = await Post.findById(req.params.id);
  if (!post) res.status(404).json({ message: 'Post not found' });
  return post;
}

// POST /api/admin/posts/:id/approve -> the post goes live for everyone
router.post('/posts/:id/approve', auth, requireAdmin, validate(rules.postId), async (req, res) => {
  try {
    const post = await loadPost(req, res);
    if (!post) return;
    const wasLive = !post.status || post.status === 'live';
    post.status = 'live';
    post.moderation = { ...(post.moderation?.toObject?.() || {}), by: 'admin', reason: `Approved by ${req.admin.email}`, imagesPending: false, checkedAt: new Date() };
    await post.save();
    if (!wasLive) {
      await CategoryCount.bump(post.category, 1);
      notifyNewPostLater(req.app.get('io'), post);
    }
    res.json({ id: post._id, status: post.status, message: 'Approved. The post is live now.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not approve the post' });
  }
});

// POST /api/admin/posts/:id/reject  { reason? } -> stays hidden; the author sees it was not approved
router.post('/posts/:id/reject', auth, requireAdmin, validate(rules.adminReject), async (req, res) => {
  try {
    const post = await loadPost(req, res);
    if (!post) return;
    const wasLive = !post.status || post.status === 'live';
    post.status = 'rejected';
    const reason = String(req.body.reason || '').trim() || 'Rejected by an admin';
    post.moderation = { ...(post.moderation?.toObject?.() || {}), by: 'admin', reason, checkedAt: new Date() };
    await post.save();
    if (wasLive) await CategoryCount.bump(post.category, -1);
    res.json({ id: post._id, status: post.status, message: 'Rejected. Only the author can still see it.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not reject the post' });
  }
});

module.exports = router;
