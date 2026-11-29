const express = require('express');
const User = require('../models/User');
const { removeVerification } = require('../utils/verification');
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

// GET /api/admin/users?q=   find accounts by name or email (for support and demos), at most 20
router.get('/users', auth, requireAdmin, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    if (q.length < 2) return res.json({ users: [] });
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const users = await User.find({ $or: [{ name: rx }, { email: rx }], demo: { $ne: true } })
      .select('name email verified university universityDomain')
      .limit(20)
      .lean();
    res.json({ users: users.map((u) => ({ id: u._id, name: u.name, email: u.email, verified: Boolean(u.verified), university: u.university || '' })) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not search accounts' });
  }
});

// POST /api/admin/users/:id/reset-verification -> { email, freed }  undo a user's university verification
router.post('/users/:id/reset-verification', auth, requireAdmin, validate(rules.postId), async (req, res) => {
  try {
    const result = await removeVerification(req.params.id);
    if (result.error) return res.status(result.status).json(result.error);
    res.json({ email: result.email, freed: result.freed });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not reset the verification' });
  }
});

// GET /api/admin/ai-status[?test=0] -> is the AI working right now, which model, and today's use
//   { configured, provider, primary, backup, test: { ok, model, ms, error } | null,
//     today: { calls, ok, failed, rateLimited, timeouts, fallbacks, byModel, fallbackBy, lastError, ... },
//     week: [{ day, calls, failed, rateLimited, fallbacks }] }
router.get('/ai-status', auth, requireAdmin, async (req, res) => {
  try {
    const ai = require('../utils/ai');
    const AiStat = require('../models/AiStat');
    let test = null;
    if (ai.isConfigured() && req.query.test !== '0') {
      const started = Date.now();
      try {
        const { data, model } = await ai.askJSON('Reply with JSON only: {"ok":true}', { expectKey: 'ok', timeoutMs: 12000, track: false });
        test = { ok: data.ok === true, model, ms: Date.now() - started, error: '' };
      } catch (err) {
        test = { ok: false, model: '', ms: Date.now() - started, error: String(err.message).slice(0, 200) };
      }
    }
    const days = [...Array(7)].map((_, i) => new Date(Date.now() - i * 86400e3).toISOString().slice(0, 10));
    const rows = await AiStat.find({ day: { $in: days } }).lean();
    const byDay = new Map(rows.map((r) => [r.day, r]));
    const t = byDay.get(days[0]) || {};
    const plain = (m) => (m instanceof Map ? Object.fromEntries(m) : m || {});
    res.json({
      configured: ai.isConfigured(),
      ...ai.models(),
      test,
      today: {
        calls: t.calls || 0,
        ok: t.ok || 0,
        failed: t.failed || 0,
        rateLimited: t.rateLimited || 0,
        timeouts: t.timeouts || 0,
        fallbacks: t.fallbacks || 0,
        byModel: plain(t.byModel),
        fallbackBy: plain(t.fallbackBy),
        lastError: t.lastError || '',
        lastErrorAt: t.lastErrorAt || null,
        lastOkAt: t.lastOkAt || null,
      },
      week: days.map((day) => {
        const r = byDay.get(day) || {};
        return { day, calls: r.calls || 0, failed: r.failed || 0, rateLimited: r.rateLimited || 0, fallbacks: r.fallbacks || 0 };
      }),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not check the AI' });
  }
});

module.exports = router;
