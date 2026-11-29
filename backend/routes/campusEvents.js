const express = require('express');
const CampusEvent = require('../models/CampusEvent');
const User = require('../models/User');
const Post = require('../models/Post');
const { hiddenUserIds } = require('../utils/blocks');
const auth = require('../middleware/auth');
const { universityOf, WINDOW_DAYS } = require('../utils/campusEvents');
const University = require('../models/University');
const CalendarRequest = require('../models/CalendarRequest');
const DOMAINS = require('../data/universities.json');
const { findFeed, trusted, approveRequest, discoverFor } = require('../utils/calendarConnect');

// "Happening at [university]": upcoming events from my university's public calendar.
// Only students verified at that university see them.
const router = express.Router();
const DAY_MS = 24 * 60 * 60 * 1000;
const RANGES = { week: 7, month: WINDOW_DAYS };
const MAX_EVENTS = 200;
const norm = (s) => String(s || '').trim().toLowerCase();

const toEvent = (e, why, timezone = '') => ({
  id: e._id,
  timezone, // the university's time zone: times are shown in it
  title: e.title,
  description: e.description,
  start: e.start,
  end: e.end,
  allDay: e.allDay,
  location: e.location,
  link: e.link,
  cards: e.cards,
  tags: e.tags,
  fits: Boolean(why),
  why: why || '',
});

// Why an event fits me: a shared skill tag first, then one of my cards
function fitFor(event, me) {
  const mine = new Map((me.interests || []).map((t) => [norm(t), t]));
  const tag = (event.tags || []).find((t) => mine.has(norm(t)));
  if (tag) return `Fits your interests: ${mine.get(norm(tag))}`;
  const card = (event.cards || []).find((c) => (me.categories || []).includes(c));
  return card ? `Fits your interests: ${card}` : '';
}

// GET /api/campus-events?range=week|month&card=Music
//   -> { university: { name, short, domain } | null, reason, events: [...], cards: [...] }
//   events: fits first (with why), then the rest, soonest first. reason: 'verify' | 'no-calendar' | ''
router.get('/', auth, async (req, res) => {
  try {
    const range = req.query.range || 'month';
    if (!RANGES[range]) return res.status(400).json({ message: 'Pick week or month' });
    const card = typeof req.query.card === 'string' ? req.query.card : '';
    const me = await User.findById(req.user.id).select('verified universityDomain university interests categories').lean();
    if (!me) return res.status(401).json({ message: 'User not found' });
    const uni = await universityOf(me);
    if (!uni) {
      // Verified at a university that isn't set up yet: still say which one ("Connect it?")
      const domain = me.verified ? String(me.universityDomain || '').toLowerCase() : '';
      const name = domain ? DOMAINS[domain] || me.university || '' : '';
      return res.json({
        university: name ? { name, short: name, domain, timezone: '' } : null,
        reason: me.verified ? 'no-calendar' : 'verify',
        events: [],
        cards: [],
      });
    }
    const now = new Date();
    const until = new Date(now.getTime() + RANGES[range] * DAY_MS);
    const inRange = { domain: uni.domain, start: { $lt: until }, $or: [{ end: { $gte: now } }, { end: null, start: { $gte: new Date(now.getTime() - 3 * 3600e3) } }] };
    const all = await CampusEvent.find(inRange).sort({ start: 1 }).limit(1000).lean();
    const cards = [...new Set(all.flatMap((e) => e.cards))].sort();
    const shown = (card ? all.filter((e) => e.cards.includes(card)) : all).map((e) => toEvent(e, fitFor(e, me), uni.timezone || ''));
    const events = [...shown.filter((e) => e.fits), ...shown.filter((e) => !e.fits)].slice(0, MAX_EVENTS);
    // "Go together": open plans per event
    const plans = await Post.aggregate([
      { $match: { 'campusEvent.id': { $in: events.map((e) => e.id) }, status: 'live', closed: { $ne: true } } },
      { $group: { _id: '$campusEvent.id', n: { $sum: 1 } } },
    ]);
    const planCount = new Map(plans.map((p) => [String(p._id), p.n]));
    events.forEach((e) => {
      e.plans = planCount.get(String(e.id)) || 0;
    });
    res.json({
      university: { name: uni.name, short: uni.short || uni.name, domain: uni.domain, timezone: uni.timezone || '' },
      reason: uni.calendarFeeds?.length ? '' : 'no-calendar',
      events,
      cards,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load campus events' });
  }
});

// GET /api/campus-events/together[?event=<id>]
//   -> { university, plans: [post, ...] }  open "Go together" posts for upcoming events at my
//   university (or one event), soonest event first. Each post has campusEvent { id, title, start }.
router.get('/together', auth, async (req, res) => {
  try {
    const me = await User.findById(req.user.id).select('verified universityDomain university lat lng').lean();
    if (!me) return res.status(401).json({ message: 'User not found' });
    const uni = await universityOf(me);
    if (!uni) return res.json({ university: null, plans: [] });
    const filter = {
      'campusEvent.domain': uni.domain,
      'campusEvent.start': { $gte: new Date(Date.now() - 3 * 3600e3) },
      status: 'live',
      closed: { $ne: true },
    };
    if (req.query.event) {
      if (!/^[a-f\d]{24}$/i.test(String(req.query.event))) return res.status(400).json({ message: 'Unknown campus event' });
      filter['campusEvent.id'] = req.query.event;
    }
    const hidden = await hiddenUserIds(req.user.id);
    if (hidden.length) filter.author = { $nin: hidden };
    // required here (not at the top) because routes/posts.js loads lots of other modules
    const { toPost, AUTHOR_FIELDS } = require('./posts');
    const posts = await Post.find(filter).sort({ 'campusEvent.start': 1, createdAt: -1 }).limit(100).populate('author', AUTHOR_FIELDS).lean();
    res.json({
      university: { name: uni.name, short: uni.short || uni.name, domain: uni.domain },
      plans: posts.map((p) => toPost(p, me)),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load plans' });
  }
});

// --- Connect your university's calendar (verified students whose university has none yet) ---
const PER_UNI_PER_DAY = 5;

// Who's asking, and whether they may: verified, and their university has no calendar yet
async function connectContext(req, res) {
  const me = await User.findById(req.user.id).select('name verified universityDomain university').lean();
  if (!me?.verified || !me.universityDomain) {
    res.status(403).json({ message: 'Verify your university email first' });
    return null;
  }
  const domain = String(me.universityDomain).toLowerCase();
  const uni = await University.findOne({ domain }).lean();
  if (uni?.calendarFeeds?.length) {
    res.status(409).json({ message: 'Your university’s calendar is already connected' });
    return null;
  }
  return { me, domain, name: uni?.name || DOMAINS[domain] || me.university || domain };
}
const linkOf = (req) => String(req.body?.url || '').trim().slice(0, 600);

// POST /api/campus-events/connect/preview { url } -> { feedUrl, type, preview: { count, titles }, autoApprove }
router.post('/connect/preview', auth, async (req, res) => {
  try {
    const ctx = await connectContext(req, res);
    if (!ctx) return;
    if (!linkOf(req)) return res.status(400).json({ message: 'Paste your university’s events page link' });
    const found = await findFeed(linkOf(req));
    if (found.error) return res.status(422).json({ message: found.error });
    res.json({ feedUrl: found.feedUrl, type: found.type, system: found.system || '', preview: found.preview, autoApprove: trusted(found, ctx.domain, ctx.name), university: ctx.name });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not check that link' });
  }
});

// POST /api/campus-events/connect { url } -> { status: 'approved' | 'pending', request }
// The server finds the feed again (never trusts the preview). One pending request per student,
// 5 a day per university. On the university's own website it's approved straight away.
router.post('/connect', auth, async (req, res) => {
  try {
    const ctx = await connectContext(req, res);
    if (!ctx) return;
    if (await CalendarRequest.exists({ user: req.user.id, status: 'pending' })) {
      return res.status(409).json({ message: 'You already have a request waiting for an admin' });
    }
    const today = await CalendarRequest.countDocuments({ domain: ctx.domain, createdAt: { $gt: new Date(Date.now() - 24 * 3600e3) } });
    if (today >= PER_UNI_PER_DAY) return res.status(429).json({ message: 'Lots of requests for your university today. Please try again tomorrow.' });
    if (!linkOf(req)) return res.status(400).json({ message: 'Paste your university’s events page link' });
    const found = await findFeed(linkOf(req));
    if (found.error) return res.status(422).json({ message: found.error });
    const request = await CalendarRequest.create({
      user: req.user.id,
      studentName: ctx.me.name || '',
      domain: ctx.domain,
      universityName: ctx.name,
      pageUrl: linkOf(req),
      feedUrl: found.feedUrl,
      feedType: found.type,
      timezone: found.timezone,
      preview: found.preview,
    });
    // On the university's own website, or a known calendar system named after it: connect now
    if (trusted(found, ctx.domain, ctx.name)) {
      const thanks = `You connected ${ctx.name}'s calendar for every student there.`;
      await approveRequest(request, { by: 'auto', message: thanks });
      return res.status(201).json({ status: 'approved', message: thanks, request: toRequest(request) });
    }
    res.status(201).json({ status: 'pending', request: toRequest(request) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not send the request' });
  }
});

const toRequest = (r) => ({ id: r._id, status: r.status, source: r.source || 'pasted', feedUrl: r.feedUrl, pageUrl: r.pageUrl, preview: r.preview, createdAt: r.createdAt, decidedAt: r.decidedAt });

// GET /api/campus-events/connect/status -> { university, connected, discovery: { status, step }, request }
// For the progress while we look for the calendar by ourselves.
router.get('/connect/status', auth, async (req, res) => {
  try {
    const me = await User.findById(req.user.id).select('verified universityDomain university').lean();
    const domain = me?.verified ? String(me.universityDomain || '').toLowerCase() : '';
    const uni = domain ? await University.findOne({ domain }).lean() : null;
    const r = await CalendarRequest.findOne({ user: req.user.id }).sort({ createdAt: -1 }).lean();
    res.json({
      university: domain ? { name: uni?.name || DOMAINS[domain] || me.university || domain, domain } : null,
      connected: Boolean(uni?.calendarFeeds?.length),
      discovery: { status: uni?.discovery?.status || '', step: uni?.discovery?.step || '' },
      request: r ? toRequest(r) : null,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not check' });
  }
});

// POST /api/campus-events/connect/discover -> { status: 'searching' }  look for my university's
// calendar by ourselves (in the background); GET /connect/status shows how it's going
router.post('/connect/discover', auth, async (req, res) => {
  try {
    const ctx = await connectContext(req, res);
    if (!ctx) return;
    discoverFor(ctx.domain, req.user.id).catch((err) => console.error('Calendar discovery failed:', err.message));
    res.status(202).json({ status: 'searching' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not start looking' });
  }
});

// POST /api/campus-events/connect/ask -> "Ask us to connect my school": a request for the admins
router.post('/connect/ask', auth, async (req, res) => {
  try {
    const ctx = await connectContext(req, res);
    if (!ctx) return;
    if (await CalendarRequest.exists({ user: req.user.id, status: 'pending' })) {
      return res.status(409).json({ message: 'You already have a request waiting for an admin' });
    }
    const request = await CalendarRequest.create({ user: req.user.id, studentName: ctx.me.name || '', domain: ctx.domain, universityName: ctx.name, source: 'ask', pageUrl: linkOf(req) });
    res.status(201).json({ status: 'pending', request: toRequest(request) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not send the request' });
  }
});

// GET /api/campus-events/connect/mine -> { request: the latest one, or null }
router.get('/connect/mine', auth, async (req, res) => {
  try {
    const r = await CalendarRequest.findOne({ user: req.user.id }).sort({ createdAt: -1 }).lean();
    res.json({ request: r ? toRequest(r) : null });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load your request' });
  }
});

module.exports = router;
module.exports.fitFor = fitFor;
