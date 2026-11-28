const express = require('express');
const mongoose = require('mongoose');
const Plan = require('../models/Plan');
const Post = require('../models/Post');
const CampusEvent = require('../models/CampusEvent');
const Interest = require('../models/Interest');
const User = require('../models/User');
const University = require('../models/University');
const auth = require('../middleware/auth');
const { titleOfPost, timingOf, dueTimes, TIMINGS } = require('../utils/reminders');

// "Going" / "Remind me" and reminders (Me > My plans). Turning reminders off never removes a plan.
//   GET    /api/plans                       my plans, soonest first
//   GET    /api/plans/status?post=|event=   { plan, eligible }
//   POST   /api/plans  { post } | { event } I'm going (posts: only if I posted it or I'm Interested)
//   DELETE /api/plans/:id                   not going any more
//   PUT    /api/plans/:id/reminders  { timing: null|morning|hour|both|custom|off, customMinutes }
//   POST   /api/plans/:id/stop              "Stop reminding me about this" (the plan stays)
//   PUT    /api/plans/all-reminders  { off }  turn every reminder off (or back on)
//   GET    /api/plans/settings, PUT  { timing, email }   my defaults (Settings > Notifications)
//   PUT    /api/plans/my-timezone  { timezone }  the browser's time zone, for "8 AM the morning of"
const router = express.Router();
const PLAN_TIMINGS = [null, 'morning', 'hour', 'both', 'custom', 'off'];
const validId = (id) => mongoose.isValidObjectId(id);

const toPlan = (p, user) => ({
  id: p._id,
  kind: p.kind,
  postId: p.post,
  eventId: p.event,
  title: p.title,
  start: p.start,
  allDay: p.allDay,
  timezone: p.timezone || '',
  status: p.status,
  timing: p.timing, // null = my default
  customMinutes: p.customMinutes,
  effectiveTiming: timingOf(p, user),
  next: dueTimes(p, user).filter((d) => !p.sent?.[d.key] && d.at > new Date()).map((d) => d.at)[0] || null,
});

const me = (req) => User.findById(req.user.id).select('universityDomain verified timezone reminderSettings').lean();

// What a plan would point at, and whether I may go -> { snapshot } or { error, status }
async function target(req, user) {
  if (req.body?.post || req.query.post) {
    const id = req.body?.post || req.query.post;
    if (!validId(id)) return { status: 400, error: 'Unknown post' };
    const post = await Post.findOne({ _id: id, ...Post.VISIBLE }).select('author text category eventDate closed').lean();
    if (!post) return { status: 404, error: 'Post not found' };
    const member = String(post.author) === String(req.user.id) || (await Interest.exists({ post: post._id, user: req.user.id }));
    return {
      kind: 'post',
      ref: { post: post._id },
      eligible: Boolean(member && !post.closed),
      why: post.closed ? 'This post is closed' : 'Say you’re interested first',
      snapshot: { title: titleOfPost(post), start: post.eventDate || null, allDay: false, timezone: '' },
    };
  }
  const id = req.body?.event || req.query.event;
  if (!validId(id)) return { status: 400, error: 'Pick a post or an event' };
  const event = await CampusEvent.findById(id).lean();
  if (!event) return { status: 404, error: 'Event not found' };
  const uni = await University.findOne({ domain: event.domain }).select('timezone').lean();
  return {
    kind: 'event',
    ref: { event: event._id },
    eligible: Boolean(user?.verified && user.universityDomain === event.domain),
    why: 'Only students at this university can go to its events here',
    snapshot: { title: event.title, start: event.start, allDay: Boolean(event.allDay), timezone: uni?.timezone || '' },
  };
}

router.get('/', auth, async (req, res) => {
  try {
    const user = await me(req);
    const plans = await Plan.find({ user: req.user.id, $or: [{ start: null }, { start: { $gt: new Date(Date.now() - 6 * 3600e3) } }] }).lean();
    plans.sort((a, b) => (a.start ? new Date(a.start).getTime() : Infinity) - (b.start ? new Date(b.start).getTime() : Infinity));
    res.json({ plans: plans.map((p) => toPlan(p, user)), defaults: { timing: user?.reminderSettings?.timing || 'both', email: Boolean(user?.reminderSettings?.email) } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load your plans' });
  }
});

router.get('/status', auth, async (req, res) => {
  try {
    const user = await me(req);
    const t = await target(req, user);
    if (t.error) return res.status(t.status).json({ message: t.error });
    const plan = await Plan.findOne({ user: req.user.id, kind: t.kind, ...t.ref }).lean();
    res.json({ plan: plan ? toPlan(plan, user) : null, eligible: t.eligible, hasTime: Boolean(t.snapshot.start) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not check' });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    const user = await me(req);
    const t = await target(req, user);
    if (t.error) return res.status(t.status).json({ message: t.error });
    if (!t.eligible) return res.status(403).json({ message: t.why });
    const plan = await Plan.findOneAndUpdate(
      { user: req.user.id, kind: t.kind, ...t.ref },
      { $setOnInsert: { user: req.user.id, kind: t.kind, ...t.ref, ...t.snapshot }, $set: { status: 'active' } },
      { upsert: true, returnDocument: 'after' }
    ).lean();
    res.status(201).json({ plan: toPlan(plan, user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save that' });
  }
});

// Mine only
async function myPlan(req, res) {
  const plan = validId(req.params.id) ? await Plan.findOne({ _id: req.params.id, user: req.user.id }) : null;
  if (!plan) res.status(404).json({ message: 'Plan not found' });
  return plan;
}

router.delete('/:id', auth, async (req, res) => {
  try {
    const plan = await myPlan(req, res);
    if (!plan) return;
    await plan.deleteOne();
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not remove it' });
  }
});

router.put('/all-reminders', auth, async (req, res) => {
  try {
    const off = req.body?.off !== false;
    await User.updateOne({ _id: req.user.id }, { $set: { 'reminderSettings.timing': off ? 'off' : 'both' } });
    // Each plan follows the default again, so nothing slips through
    await Plan.updateMany({ user: req.user.id }, { $set: { timing: null, customMinutes: null } });
    res.json({ timing: off ? 'off' : 'both' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not change your reminders' });
  }
});

router.get('/settings', auth, async (req, res) => {
  const user = await me(req);
  res.json({ timing: user?.reminderSettings?.timing || 'both', email: Boolean(user?.reminderSettings?.email) });
});

router.put('/settings', auth, async (req, res) => {
  try {
    const set = {};
    if (req.body?.timing !== undefined) {
      if (!TIMINGS.includes(req.body.timing)) return res.status(400).json({ message: 'Pick morning, hour, both or off' });
      set['reminderSettings.timing'] = req.body.timing;
    }
    if (req.body?.email !== undefined) {
      if (typeof req.body.email !== 'boolean') return res.status(400).json({ message: 'Email must be on or off' });
      set['reminderSettings.email'] = req.body.email;
    }
    if (!Object.keys(set).length) return res.status(400).json({ message: 'Nothing to change' });
    await User.updateOne({ _id: req.user.id }, { $set: set });
    const user = await me(req);
    res.json({ timing: user.reminderSettings?.timing || 'both', email: Boolean(user.reminderSettings?.email) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save' });
  }
});

router.put('/my-timezone', auth, async (req, res) => {
  const zone = String(req.body?.timezone || '').slice(0, 60);
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
  } catch {
    return res.status(400).json({ message: 'Unknown time zone' });
  }
  await User.updateOne({ _id: req.user.id }, { $set: { timezone: zone } });
  res.json({ timezone: zone });
});

router.put('/:id/reminders', auth, async (req, res) => {
  try {
    const plan = await myPlan(req, res);
    if (!plan) return;
    const timing = req.body?.timing ?? null;
    if (!PLAN_TIMINGS.includes(timing)) return res.status(400).json({ message: 'Pick a reminder time' });
    let minutes = null;
    if (timing === 'custom') {
      minutes = Number(req.body?.customMinutes);
      if (!Number.isInteger(minutes) || minutes < 5 || minutes > 7 * 24 * 60) return res.status(400).json({ message: 'Pick between 5 minutes and 7 days before' });
    }
    // What already went out stays sent, so changing the timing never repeats a reminder
    Object.assign(plan, { timing, customMinutes: minutes });
    await plan.save();
    res.json({ plan: toPlan(plan.toObject(), await me(req)) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not change the reminder' });
  }
});

router.post('/:id/stop', auth, async (req, res) => {
  try {
    const plan = await myPlan(req, res);
    if (!plan) return;
    plan.timing = 'off';
    await plan.save();
    res.json({ plan: toPlan(plan.toObject(), await me(req)) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not stop the reminders' });
  }
});

module.exports = router;
