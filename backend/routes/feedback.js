const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Feedback = require('../models/Feedback');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { requireAdmin } = require('../utils/admin');
const { pictureProblem } = require('../utils/pictures');
const { storeImages } = require('../utils/cloudinary');

// The Feedback tab: anyone can send feedback (logged in or not); admins read it and mark it done.
//   POST  /api/feedback                 { doing, message, rating 1-5, screenshot?, page, device }
//   GET   /api/feedback/admin?status=new|done|all   (admins) newest first
//   PATCH /api/feedback/admin/:id       { done: true|false } (admins)
const router = express.Router();
const LIST_SIZE = 200;
const LIMIT_PER_IP = 30; // sends per IP every 10 minutes, so a script can't flood it
const LIMIT_WINDOW_MS = 10 * 60 * 1000;
const sends = new Map(); // ip -> [timestamps]

const clip = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Logged in? Feedback then carries who sent it. A missing or bad token just means "logged out".
function userIdFrom(req) {
  const [scheme, token] = String(req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  try {
    return jwt.verify(token, process.env.JWT_SECRET).id || null;
  } catch {
    return null;
  }
}

function tooMany(ip, now = Date.now()) {
  const recent = (sends.get(ip) || []).filter((t) => now - t < LIMIT_WINDOW_MS);
  if (recent.length >= LIMIT_PER_IP) return true;
  sends.set(ip, [...recent, now]);
  return false;
}

router.post('/', async (req, res) => {
  try {
    if (tooMany(req.ip)) return res.status(429).json({ message: 'Thanks! That’s a lot of feedback at once. Please try again in a few minutes.' });
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const doing = clip(body.doing, 500);
    const message = clip(body.message, 2000);
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ message: 'Pick a rating from 1 to 5' });
    if (!doing && !message) return res.status(400).json({ message: 'Tell us what you were doing or what happened' });

    let screenshot = '';
    if (body.screenshot) {
      const problem = pictureProblem(body.screenshot, 1);
      if (problem) return res.status(400).json({ message: problem.replace('Picture 1', 'The screenshot') });
      [screenshot] = await storeImages([body.screenshot]);
    }

    const d = body.device && typeof body.device === 'object' ? body.device : {};
    const saved = await Feedback.create({
      user: userIdFrom(req),
      doing,
      message,
      rating,
      screenshot,
      page: clip(body.page, 300),
      device: {
        userAgent: clip(d.userAgent, 400) || clip(req.headers['user-agent'], 400),
        screen: clip(d.screen, 30),
        viewport: clip(d.viewport, 30),
        language: clip(d.language, 20),
        mode: clip(d.mode, 10),
        touch: Boolean(d.touch),
      },
    });
    res.status(201).json({ id: saved._id, message: 'Thanks for the feedback!' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not send your feedback. Please try again.' });
  }
});

// GET /api/feedback/admin?status=new|done|all -> { feedback: [...], counts: { new, done } }
router.get('/admin', auth, requireAdmin, async (req, res) => {
  try {
    const status = ['new', 'done'].includes(req.query.status) ? req.query.status : req.query.status === 'all' ? null : 'new';
    const [rows, open, done] = await Promise.all([
      Feedback.find(status ? { status } : {}).sort({ createdAt: -1, _id: -1 }).limit(LIST_SIZE).populate('user', 'name email').lean(),
      Feedback.countDocuments({ status: 'new' }),
      Feedback.countDocuments({ status: 'done' }),
    ]);
    res.json({
      counts: { new: open, done },
      feedback: rows.map((f) => ({
        id: f._id,
        doing: f.doing,
        message: f.message,
        rating: f.rating,
        screenshot: f.screenshot,
        page: f.page,
        device: f.device,
        status: f.status,
        doneBy: f.doneBy,
        doneAt: f.doneAt,
        createdAt: f.createdAt,
        from: f.user ? { name: f.user.name, email: f.user.email } : null,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load feedback' });
  }
});

// PATCH /api/feedback/admin/:id { done } -> the new status
router.patch('/admin/:id', auth, requireAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Feedback not found' });
    const done = req.body?.done !== false;
    const f = await Feedback.findByIdAndUpdate(
      req.params.id,
      done ? { status: 'done', doneBy: req.admin.email, doneAt: new Date() } : { status: 'new', doneBy: '', doneAt: null },
      { returnDocument: 'after' }
    ).lean();
    if (!f) return res.status(404).json({ message: 'Feedback not found' });
    res.json({ id: f._id, status: f.status });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not update the feedback' });
  }
});

module.exports = router;
