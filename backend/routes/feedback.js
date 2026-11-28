const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Feedback = require('../models/Feedback');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { requireAdmin } = require('../utils/admin');
const { pictureProblem } = require('../utils/pictures');
const { storeImages } = require('../utils/cloudinary');
const SURVEY = require('../../shared/survey.json');

// The Feedback tab: anyone can send feedback (logged in or not); admins read it and mark it done.
//   POST  /api/feedback                 { scores: { ease: 1-10, ... }, choices: { tried: [...], ... },
//                                         message?, screenshot?, page, device }   (shared/survey.json)
//   GET   /api/feedback/admin?status=new|done|all   (admins) newest first
//   GET   /api/feedback/admin/summary    (admins) averages per slider, counts per choice
//   GET   /api/feedback/admin/csv        (admins) every response as a spreadsheet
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

// The survey answers, checked against shared/survey.json -> { scores, choices } or { error }
function readSurvey(body) {
  const rawScores = body.scores && typeof body.scores === 'object' ? body.scores : {};
  const scores = {};
  for (const s of SURVEY.sliders) {
    const v = Number(rawScores[s.id]);
    if (!Number.isInteger(v) || v < 1 || v > 10) return { error: `Pick 1 to 10 for “${s.label}”` };
    scores[s.id] = v;
  }
  const rawChoices = body.choices && typeof body.choices === 'object' ? body.choices : {};
  const choices = {};
  for (const q of SURVEY.choices) {
    const picked = Array.isArray(rawChoices[q.id]) ? rawChoices[q.id] : [];
    const allowed = new Set(q.options.map((o) => o.id));
    if (picked.some((id) => !allowed.has(id))) return { error: `Unknown answer for “${q.label}”` };
    choices[q.id] = [...new Set(picked)];
  }
  return { scores, choices };
}

// Plain object from a stored Map (or an older row without one)
const plain = (m) => (m instanceof Map ? Object.fromEntries(m) : m || {});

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
    const answers = readSurvey(body);
    if (answers.error) return res.status(400).json({ message: answers.error });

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
      scores: answers.scores,
      choices: answers.choices,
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
        scores: plain(f.scores),
        choices: plain(f.choices),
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

// GET /api/feedback/admin/summary
//   -> { total, averages: { ease: 7.4, ... }, counts: { tried: { map: 5, ... }, ... }, survey }
router.get('/admin/summary', auth, requireAdmin, async (req, res) => {
  try {
    const rows = await Feedback.find({ scores: { $exists: true } }).select('scores choices').lean();
    const averages = {};
    for (const s of SURVEY.sliders) {
      const values = rows.map((r) => plain(r.scores)[s.id]).filter((v) => typeof v === 'number');
      averages[s.id] = values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null;
    }
    const counts = {};
    for (const q of SURVEY.choices) {
      counts[q.id] = Object.fromEntries(q.options.map((o) => [o.id, 0]));
      for (const r of rows) for (const id of plain(r.choices)[q.id] || []) if (id in counts[q.id]) counts[q.id][id] += 1;
    }
    res.json({ total: rows.length, averages, counts, survey: SURVEY });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load the survey results' });
  }
});

// GET /api/feedback/admin/csv -> groupites-feedback.csv (one row per response, newest first)
const csvCell = (v) => {
  const s = String(v ?? '');
  // Quote everything; a leading = + - @ is made safe so spreadsheets don't run it as a formula
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
router.get('/admin/csv', auth, requireAdmin, async (req, res) => {
  try {
    const rows = await Feedback.find().sort({ createdAt: -1 }).populate('user', 'name email').lean();
    const head = ['date', 'from', ...SURVEY.sliders.map((s) => s.id), ...SURVEY.choices.map((q) => q.id), 'anything else', 'old rating', 'old doing', 'page', 'screen', 'mode', 'screenshot', 'status'];
    const lines = rows.map((f) => {
      const sc = plain(f.scores);
      const ch = plain(f.choices);
      return [
        f.createdAt.toISOString(),
        f.user ? `${f.user.name} <${f.user.email}>` : 'logged out',
        ...SURVEY.sliders.map((s) => sc[s.id] ?? ''),
        ...SURVEY.choices.map((q) => (ch[q.id] || []).join('; ')),
        f.message,
        f.rating ?? '',
        f.doing,
        f.page,
        f.device?.screen,
        f.device?.mode,
        f.screenshot && !f.screenshot.startsWith('data:') ? f.screenshot : f.screenshot ? '(picture saved in the database)' : '',
        f.status,
      ]
        .map(csvCell)
        .join(',');
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="groupites-feedback.csv"');
    res.send(`\ufeff${[head.map(csvCell).join(','), ...lines].join('\r\n')}`);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not make the CSV' });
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
