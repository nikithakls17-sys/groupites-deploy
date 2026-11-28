const express = require('express');
const CampusEvent = require('../models/CampusEvent');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { universityOf, WINDOW_DAYS } = require('../utils/campusEvents');

// "Happening at [university]": upcoming events from my university's public calendar.
// Only students verified at that university see them.
const router = express.Router();
const DAY_MS = 24 * 60 * 60 * 1000;
const RANGES = { week: 7, month: WINDOW_DAYS };
const MAX_EVENTS = 200;
const norm = (s) => String(s || '').trim().toLowerCase();

const toEvent = (e, why) => ({
  id: e._id,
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
      return res.json({
        university: null,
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
    const shown = (card ? all.filter((e) => e.cards.includes(card)) : all).map((e) => toEvent(e, fitFor(e, me)));
    const events = [...shown.filter((e) => e.fits), ...shown.filter((e) => !e.fits)].slice(0, MAX_EVENTS);
    res.json({
      university: { name: uni.name, short: uni.short || uni.name, domain: uni.domain },
      reason: uni.calendarFeeds?.length ? '' : 'no-calendar',
      events,
      cards,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load campus events' });
  }
});

module.exports = router;
module.exports.fitFor = fitFor;
