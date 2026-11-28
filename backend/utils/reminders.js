// Reminders for things I'm going to (models/Plan.js): the morning of the event (8 AM in my time
// zone) and/or 1 hour before (or a custom time), as chosen in Settings > Notifications or per plan.
// Delivered in the notifications panel and badge; by email only if I turned on "Email me reminders".
//
// The job runs at start-up and every 5 minutes. It works from "what is due by now and not sent
// yet", so after Render's free server wakes from sleep it catches up instead of skipping: one
// reminder per plan even if several were missed, and never once the event has started.
// It also tells me when something I'm going to is cancelled (closed / deleted / dropped from the
// calendar) or its time changes, and stays quiet if I left the group.
const Plan = require('../models/Plan');
const Post = require('../models/Post');
const CampusEvent = require('../models/CampusEvent');
const Interest = require('../models/Interest');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { zonedTime } = require('./calendarFeeds');

const MINUTE = 60e3;
const HOUR = 60 * MINUTE;
const MORNING_HOUR = 8;
const EVERY_MS = 5 * MINUTE;
const DEFAULT_ZONE = 'America/Chicago'; // UCM, when nobody told us better
const TIMINGS = ['morning', 'hour', 'both', 'off'];

const validZone = (z) => {
  if (!z) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: z });
    return true;
  } catch {
    return false;
  }
};
const zoneOf = (plan, user) => [plan.timezone, user?.timezone, DEFAULT_ZONE].find(validZone);

// "Fri, Dec 4, 6:00 PM CST" in a time zone
function formatIn(date, zone) {
  return new Date(date).toLocaleString('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
}

// 8:00 AM on the event's day, in my time zone
function morningOf(start, zone) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(start)).map((x) => [x.type, x.value])
  );
  return zonedTime(+p.year, +p.month, +p.day, MORNING_HOUR, 0, 0, zone);
}

// My timing for this plan: its own, else my default, else both
const timingOf = (plan, user) => plan.timing || user?.reminderSettings?.timing || 'both';

// When this plan's reminders are due -> [{ key: 'morning' | 'before', at }]
function dueTimes(plan, user) {
  const timing = timingOf(plan, user);
  if (timing === 'off' || !plan.start) return [];
  const start = new Date(plan.start);
  const out = [];
  if (timing === 'morning' || timing === 'both') {
    const at = morningOf(start, zoneOf(plan, user));
    if (at < start) out.push({ key: 'morning', at }); // an event before 8 AM gets no "this morning" reminder
  }
  if (timing === 'hour' || timing === 'both') out.push({ key: 'before', at: new Date(start.getTime() - HOUR) });
  if (timing === 'custom' && plan.customMinutes) out.push({ key: 'before', at: new Date(start.getTime() - plan.customMinutes * MINUTE) });
  return out;
}

// What the plan points at now -> { gone } | { left } | { title, start, allDay }
async function currentOf(plan) {
  if (plan.kind === 'post') {
    const post = await Post.findById(plan.post).select('author text category eventDate closed status').lean();
    if (!post || post.closed || (post.status && post.status !== 'live')) return { gone: true };
    const member = String(post.author) === String(plan.user) || (await Interest.exists({ post: post._id, user: plan.user }));
    if (!member) return { left: true };
    return { title: titleOfPost(post), start: post.eventDate || null, allDay: false };
  }
  const event = await CampusEvent.findById(plan.event).select('title start allDay').lean();
  if (!event) return { gone: true };
  return { title: event.title, start: event.start, allDay: Boolean(event.allDay) };
}

function titleOfPost(post) {
  const text = String(post.text || '').trim().replace(/\s+/g, ' ');
  if (!text) return `${post.category} post`;
  return text.length > 60 ? `${text.slice(0, 60).trim()}…` : text;
}

const say = async (plan, type, text) => {
  const n = await Notification.create({ user: plan.user, type, post: plan.post || null, event: plan.event || null, plan: plan._id, text });
  require('./notify').ping?.(null, plan.user, type);
  return n;
};

// One pass. -> { reminders, emails, changed, cancelled } (for tests). `sendEmail` is injectable.
async function runReminders({ now = new Date(), sendEmail } = {}) {
  const send = sendEmail || require('./email').sendEmail;
  const plans = await Plan.find({ status: 'active', $or: [{ start: null }, { start: { $gt: new Date(now.getTime() - 6 * HOUR) } }] }).limit(5000);
  const users = new Map(
    (await User.find({ _id: { $in: [...new Set(plans.map((p) => String(p.user)))] } }).select('email name timezone reminderSettings').lean()).map((u) => [String(u._id), u])
  );
  const counts = { reminders: 0, emails: 0, changed: 0, cancelled: 0 };

  for (const plan of plans) {
    const user = users.get(String(plan.user));
    if (!user) continue;
    const cur = await currentOf(plan);
    if (cur.gone) {
      plan.status = 'cancelled';
      await plan.save();
      // Only worth telling if it hadn't happened yet
      if (!plan.start || plan.start > now) {
        await say(plan, 'plan_changed', `Cancelled: ${plan.title || 'something you were going to'}`);
        counts.cancelled += 1;
      }
      continue;
    }
    if (cur.left) continue; // left the group: no reminders (and nothing to announce)

    const before = plan.start ? new Date(plan.start).getTime() : null;
    const after = cur.start ? new Date(cur.start).getTime() : null;
    if (before !== after) {
      Object.assign(plan, { start: cur.start, title: cur.title, allDay: cur.allDay, sent: { morning: false, before: false } });
      await plan.save();
      if (before !== null && after !== null && after > now.getTime()) {
        await say(plan, 'plan_changed', `Time changed: ${cur.title} is now ${formatIn(cur.start, zoneOf(plan, user))}`);
        counts.changed += 1;
      }
    } else if (plan.title !== cur.title) {
      plan.title = cur.title;
      await plan.save();
    }
    if (!plan.start || plan.start <= now) continue; // started already: never remind late

    const missed = dueTimes(plan, user).filter((d) => !plan.sent[d.key] && d.at <= now);
    if (!missed.length) continue;
    // One reminder, even if several were missed while the server slept
    missed.forEach((d) => {
      plan.sent[d.key] = true;
    });
    plan.markModified('sent');
    await plan.save();
    const when = formatIn(plan.start, zoneOf(plan, user));
    const text = `Reminder: ${plan.title} · ${when}`;
    await say(plan, 'reminder', text);
    counts.reminders += 1;
    if (user.reminderSettings?.email && user.email) {
      try {
        const { brandHtml } = require('./email');
        await send({
          to: user.email,
          subject: `Reminder: ${plan.title}`,
          text: `${plan.title}\n${when}\n\nYou can change or stop reminders in Groupites under Me > My plans.`,
          html: brandHtml(`<p style="font-size:18px;font-weight:bold">${escapeHtml(plan.title)}</p><p>${escapeHtml(when)}</p><p style="color:#666">Change or stop reminders in Groupites under Me › My plans.</p>`),
        });
        counts.emails += 1;
      } catch (err) {
        console.error('Could not email a reminder:', err.message);
      }
    }
  }
  return counts;
}

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// At start-up (catches up after Render's sleep) and every 5 minutes
let running = false;
function start() {
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await runReminders();
    } catch (err) {
      console.error('Reminder job failed:', err.message);
    } finally {
      running = false;
    }
  };
  setTimeout(run, 15 * 1000).unref();
  setInterval(run, EVERY_MS).unref();
}

module.exports = { runReminders, dueTimes, morningOf, formatIn, timingOf, currentOf, titleOfPost, start, TIMINGS, DEFAULT_ZONE };
