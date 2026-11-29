const express = require('express');
const mongoose = require('mongoose');
const University = require('../models/University');
const CampusEvent = require('../models/CampusEvent');
const auth = require('../middleware/auth');
const { requireAdmin } = require('../utils/admin');
const { importAll } = require('../utils/campusEvents');
const DOMAINS = require('../data/universities.json');
const CalendarRequest = require('../models/CalendarRequest');
const { approveRequest, locateLater } = require('../utils/calendarConnect');

// Admin page > University calendars: which universities' event feeds we import.
// Mounted on /api/admin/calendars. Admins only.
const router = express.Router();
const TYPES = ['ical', 'rss'];

// Only public web addresses. On a laptop (not production) local addresses are allowed for tests.
function feedUrlProblem(raw) {
  let url;
  try {
    url = new URL(String(raw || '').trim());
  } catch {
    return 'Enter the full feed address, starting with https://';
  }
  if (!['http:', 'https:'].includes(url.protocol)) return 'The feed address must start with https://';
  const privateHost = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?$)/i.test(url.hostname);
  // On Render (or in production) only public addresses; local ones are allowed on a laptop for tests
  if (privateHost && (process.env.RENDER || process.env.NODE_ENV === 'production')) return 'That address is not a public feed';
  return '';
}

const toAdmin = async (u) => ({
  id: u._id,
  domain: u.domain,
  name: u.name,
  short: u.short,
  timezone: u.timezone || '',
  located: typeof u.lat === 'number',
  upcoming: await CampusEvent.countDocuments({ domain: u.domain }),
  feeds: u.calendarFeeds.map((f) => ({
    id: f._id,
    url: f.url,
    type: f.type,
    addedBy: f.addedBy,
    lastImportedAt: f.lastImportedAt,
    lastCount: f.lastCount,
    lastError: f.lastError,
  })),
});

// GET /api/admin/calendars -> [{ id, domain, name, short, upcoming, feeds: [...] }]
router.get('/', auth, requireAdmin, async (req, res) => {
  try {
    const list = await University.find().sort({ name: 1 }).lean();
    res.json(await Promise.all(list.map(toAdmin)));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load the calendars' });
  }
});

// POST /api/admin/calendars/feeds  { domain, url, type?, name?, short? } -> the university
// Adds a feed; the university is created if it's new (its name comes from the universities list).
router.post('/feeds', auth, requireAdmin, async (req, res) => {
  try {
    const domain = String(req.body?.domain || '').trim().toLowerCase().replace(/^@/, '');
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return res.status(400).json({ message: 'Enter the university email domain, e.g. ucmo.edu' });
    const urlProblem = feedUrlProblem(req.body?.url);
    if (urlProblem) return res.status(400).json({ message: urlProblem });
    const url = String(req.body.url).trim();
    const type = req.body?.type || (/\.ics(\?|$)/i.test(url) ? 'ical' : 'rss');
    if (!TYPES.includes(type)) return res.status(400).json({ message: 'The type must be ical or rss' });
    let uni = await University.findOne({ domain });
    if (!uni) {
      // A new university: its name comes from the universities list (or the admin types it)
      const name = String(req.body?.name || DOMAINS[domain] || '').trim().slice(0, 160);
      if (!name) return res.status(400).json({ message: 'We don’t know that university. Add its name too.' });
      uni = new University({ domain, name, short: String(req.body?.short || '').slice(0, 20) });
    }
    if (uni.calendarFeeds.some((f) => f.url === url)) return res.status(409).json({ message: 'That feed is already added' });
    uni.calendarFeeds.push({ url, type, addedBy: req.admin.email });
    await uni.save();
    locateLater(uni.domain, url); // map location and time zone, in the background
    res.status(201).json(await toAdmin(uni.toObject()));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not add the feed' });
  }
});

// DELETE /api/admin/calendars/:domain/feeds/:feedId -> the university (its events from that feed go too)
router.delete('/:domain/feeds/:feedId', auth, requireAdmin, async (req, res) => {
  try {
    const uni = await University.findOne({ domain: String(req.params.domain).toLowerCase() });
    const feed = uni?.calendarFeeds.id(req.params.feedId);
    if (!feed) return res.status(404).json({ message: 'Feed not found' });
    const { url } = feed;
    feed.deleteOne();
    await uni.save();
    await CampusEvent.deleteMany({ domain: uni.domain, feedUrl: url });
    res.json(await toAdmin(uni.toObject()));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not remove the feed' });
  }
});

// GET /api/admin/calendars/requests?status=pending|approved|rejected -> [{ id, student, domain, university, pageUrl, feedUrl, preview, status, ... }]
router.get('/requests', auth, requireAdmin, async (req, res) => {
  try {
    const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
    const rows = await CalendarRequest.find({ status }).sort({ createdAt: -1 }).limit(100).lean();
    res.json(
      rows.map((r) => ({
        id: r._id,
        student: r.studentName,
        domain: r.domain,
        university: r.universityName,
        pageUrl: r.pageUrl,
        feedUrl: r.feedUrl,
        preview: r.preview,
        source: r.source || 'pasted',
        status: r.status,
        decidedBy: r.decidedBy,
        createdAt: r.createdAt,
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load the requests' });
  }
});

// POST /api/admin/calendars/requests/:id/approve | reject -> { status }
router.post('/requests/:id/:decision', auth, requireAdmin, async (req, res) => {
  try {
    const { decision } = req.params;
    if (!['approve', 'reject'].includes(decision)) return res.status(404).json({ message: 'Not found' });
    const r = mongoose.isValidObjectId(req.params.id) ? await CalendarRequest.findById(req.params.id) : null;
    if (!r) return res.status(404).json({ message: 'Request not found' });
    if (r.status !== 'pending') return res.status(409).json({ message: `Already ${r.status}` });
    if (decision === 'approve') {
      await approveRequest(r, { by: req.admin.email });
    } else {
      Object.assign(r, { status: 'rejected', decidedBy: req.admin.email, decidedAt: new Date() });
      await r.save();
    }
    res.json({ status: r.status });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save the decision' });
  }
});

// POST /api/admin/calendars/refresh  { domain? } -> { results: [{ domain, url, ok, upcoming, added, updated, removed, error }] }
router.post('/refresh', auth, requireAdmin, async (req, res) => {
  try {
    const domain = req.body?.domain ? String(req.body.domain).toLowerCase() : undefined;
    res.json({ results: await importAll({ domain }) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not refresh the calendars' });
  }
});

module.exports = router;
