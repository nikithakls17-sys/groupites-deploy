// Reminders and My plans: "Going" / "Remind me" on posts I'm part of and on campus events; reminders
// the morning of (8 AM in my time zone) and 1 hour before, or my own timing per plan; catching up
// after the server slept; email only when I opt in; none for closed posts or groups I left; a note
// when something I'm going to is cancelled or moves; "Stop reminding me" and "Turn off all".
// The job runs here with a pretend "now" 10+ days ahead (the running server's own job can't fire on
// these test events) and a fake email sender. Backend must be running:
//   node scripts/test-reminders.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Post = require('../models/Post');
const Interest = require('../models/Interest');
const Plan = require('../models/Plan');
const Notification = require('../models/Notification');
const CampusEvent = require('../models/CampusEvent');
const University = require('../models/University');
const { runReminders, dueTimes, morningOf } = require('../utils/reminders');
const { zonedTime } = require('../utils/calendarFeeds');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
const MIN = 60e3;
const DAY = 24 * 60 * MIN;
const ZONE = 'America/Chicago';
const DOMAIN = `remind-test-${Date.now()}.edu`;

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};
async function call(method, url, token, body) {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
// `days` from now at `hour`:00 in Chicago
function chicago(days, hour) {
  const d = new Date(Date.now() + days * DAY);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
  return zonedTime(+p.year, +p.month, +p.day, hour, 0, 0, ZONE);
}
const at = (date, minutes) => new Date(date.getTime() + minutes * MIN);

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const [me, other, poster] = await Promise.all(['user5@seed.test', 'user6@seed.test', 'user13@seed.test'].map((email) => User.findOne({ email }).lean()));
  const saved = { verified: me.verified, universityDomain: me.universityDomain || '', timezone: me.timezone || '', reminderSettings: me.reminderSettings || { timing: 'both', email: false } };
  const tme = jwt.sign({ id: me._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const tother = jwt.sign({ id: other._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const emails = [];
  const sendEmail = async (m) => emails.push(m);
  const notes = (type) => Notification.find({ user: me._id, type }).sort({ createdAt: 1 }).lean();
  const posts = [];
  try {
    await User.updateOne({ _id: me._id }, { verified: true, universityDomain: DOMAIN, timezone: ZONE, reminderSettings: { timing: 'both', email: false } });
    await University.create({ domain: DOMAIN, name: 'Remind Test University', timezone: ZONE });

    // --- Going / Remind me ---
    const T = chicago(10, 18); // 6 PM in 10 days
    const [jam] = await Post.create([{ author: poster._id, category: 'Music', text: 'Guitar jam in the park', eventDate: T, status: 'live' }]);
    posts.push(jam._id);
    check((await call('POST', '/api/plans', tme, { post: String(jam._id) })).status === 403, 'you can’t go to a post you’re not part of yet');
    await Interest.create({ post: jam._id, user: me._id });
    const status = await call('GET', `/api/plans/status?post=${jam._id}`, tme);
    check(status.data.eligible === true && status.data.plan === null && status.data.hasTime === true, 'after pressing Interested, “Remind me” is offered');
    const going = await call('POST', '/api/plans', tme, { post: String(jam._id) });
    check(going.status === 201 && going.data.plan.title === 'Guitar jam in the park', 'Going adds it to My plans');
    const plan = await Plan.findById(going.data.plan.id);

    // --- When reminders are due ---
    const due = dueTimes(plan.toObject(), { timezone: ZONE, reminderSettings: { timing: 'both' } });
    const morning = morningOf(T, ZONE);
    check(due.some((d) => d.key === 'morning' && +d.at === +morning) && due.some((d) => d.key === 'before' && +d.at === +at(T, -60)), 'due the morning of (8 AM in my time zone) and 1 hour before');
    check(Number(new Intl.DateTimeFormat('en-US', { timeZone: ZONE, hour: 'numeric', hourCycle: 'h23' }).format(morning)) === 8, 'the morning one is at 8 AM Chicago time');

    let r = await runReminders({ now: at(morning, -5), sendEmail });
    check((await notes('reminder')).length === 0, 'nothing before it’s due');
    r = await runReminders({ now: at(morning, 5), sendEmail });
    const first = await notes('reminder');
    check(first.length === 1 && /Guitar jam in the park/.test(first[0].text) && /CST|CDT/.test(first[0].text), `the morning reminder, with the time and its time zone (“${first[0]?.text}”)`);
    await runReminders({ now: at(morning, 10), sendEmail });
    check((await notes('reminder')).length === 1, 'never twice');
    await runReminders({ now: at(T, -55), sendEmail });
    check((await notes('reminder')).length === 2, 'then 1 hour before');
    await call('PUT', `/api/plans/${plan._id}/reminders`, tme, { timing: 'morning' });
    await call('PUT', `/api/plans/${plan._id}/reminders`, tme, { timing: 'both' });
    await runReminders({ now: at(T, -50), sendEmail });
    check((await notes('reminder')).length === 2, 'changing the timing never repeats a reminder that already went out');
    check(emails.length === 0, 'no emails unless I turned them on');
    const panel = await call('GET', '/api/notifications/recent', tme);
    check(panel.data.items.some((i) => i.type === 'reminder' && i.planId === String(plan._id)), 'reminders show in the notifications panel (with a way to stop them)');
    check((await call('GET', '/api/notifications', tme)).data.notifications >= 2, 'and in the badge');

    // --- Catching up after the server slept ---
    const T2 = chicago(12, 18);
    const [event] = await CampusEvent.create([{ domain: DOMAIN, feedUrl: 'https://x.edu/c.ics', uid: `r-${Date.now()}`, title: 'Winter Concert', start: T2 }]);
    const ev = await call('POST', '/api/plans', tme, { event: String(event._id) });
    check(ev.status === 201 && ev.data.plan.timezone === ZONE, 'campus events can be planned too, in the university’s time zone');
    await User.updateOne({ _id: me._id }, { 'reminderSettings.email': true });
    await runReminders({ now: at(T2, -20), sendEmail }); // asleep through 8 AM and 5 PM
    const concert = (await notes('reminder')).filter((n) => String(n.event) === String(event._id));
    check(concert.length === 1, 'woken up late: one catch-up reminder, not one per missed time');
    check(emails.length === 1 && emails[0].to === me.email && /Winter Concert/.test(emails[0].subject), 'and an email, now that “Email me reminders” is on');
    await runReminders({ now: at(T2, 5), sendEmail });
    check((await notes('reminder')).filter((n) => String(n.event) === String(event._id)).length === 1, 'nothing once it has started');
    await User.updateOne({ _id: me._id }, { 'reminderSettings.email': false });

    // --- My timing per plan ---
    const T3 = chicago(14, 18);
    const [study] = await Post.create([{ author: poster._id, category: 'Study Groups', text: 'Calculus study group', eventDate: T3, status: 'live' }]);
    posts.push(study._id);
    await Interest.create({ post: study._id, user: me._id });
    const p3 = (await call('POST', '/api/plans', tme, { post: String(study._id) })).data.plan;
    const custom = await call('PUT', `/api/plans/${p3.id}/reminders`, tme, { timing: 'custom', customMinutes: 120 });
    check(custom.status === 200 && custom.data.plan.effectiveTiming === 'custom', 'a custom time like “2 hours before”');
    await runReminders({ now: at(morningOf(T3, ZONE), 5), sendEmail });
    const studyNotes = async () => (await notes('reminder')).filter((n) => String(n.post) === String(study._id));
    check((await studyNotes()).length === 0, 'custom replaces the morning one');
    await runReminders({ now: at(T3, -115), sendEmail });
    check((await studyNotes()).length === 1, 'and comes 2 hours before');
    const stop = await call('POST', `/api/plans/${p3.id}/stop`, tme);
    check(stop.status === 200 && stop.data.plan.effectiveTiming === 'off' && (await Plan.exists({ _id: p3.id })), '“Stop reminding me about this” turns it off but keeps me going');

    // --- My default: morning only ---
    check((await call('PUT', '/api/plans/settings', tme, { timing: 'morning' })).data.timing === 'morning', 'Settings: morning only');
    const T4 = chicago(15, 18);
    const [run] = await Post.create([{ author: poster._id, category: 'Sports & Fitness', text: 'Evening run', eventDate: T4, status: 'live' }]);
    posts.push(run._id);
    await Interest.create({ post: run._id, user: me._id });
    await call('POST', '/api/plans', tme, { post: String(run._id) });
    const runNotes = async () => (await notes('reminder')).filter((n) => String(n.post) === String(run._id)).length;
    await runReminders({ now: at(morningOf(T4, ZONE), 5), sendEmail });
    await runReminders({ now: at(T4, -50), sendEmail });
    check((await runNotes()) === 1, 'with morning only: the morning reminder, and no 1-hour one');

    // --- Changes: time moved, cancelled, left the group ---
    await Post.updateOne({ _id: run._id }, { eventDate: at(T4, 60) });
    await runReminders({ now: at(morningOf(T4, ZONE), -60), sendEmail });
    const changed = await notes('plan_changed');
    check(changed.some((n) => /^Time changed: Evening run/.test(n.text) && /(CST|CDT)/.test(n.text)), 'a moved time is announced');
    const beforeClose = await runNotes();
    await Post.updateOne({ _id: run._id }, { closed: true });
    await runReminders({ now: at(T4, -30), sendEmail });
    check((await notes('plan_changed')).some((n) => /^Cancelled: Evening run/.test(n.text)), 'a closed post is announced as cancelled');
    check((await runNotes()) === beforeClose, 'and gets no more reminders');
    check((await Plan.findOne({ user: me._id, post: run._id }).lean()).status === 'cancelled', 'it shows as cancelled in My plans');
    await CampusEvent.deleteOne({ _id: event._id });
    await runReminders({ now: at(T2, -600), sendEmail });
    check((await notes('plan_changed')).some((n) => /^Cancelled: Winter Concert/.test(n.text)), 'an event dropped from the calendar is announced as cancelled');

    await call('PUT', '/api/plans/settings', tme, { timing: 'both' });
    const T5 = chicago(16, 18);
    const [left] = await Post.create([{ author: poster._id, category: 'Gaming', text: 'Board games', eventDate: T5, status: 'live' }]);
    posts.push(left._id);
    await Interest.create({ post: left._id, user: me._id });
    await call('POST', '/api/plans', tme, { post: String(left._id) });
    await Interest.deleteOne({ post: left._id, user: me._id });
    await runReminders({ now: at(T5, -50), sendEmail });
    check((await notes('reminder')).filter((n) => String(n.post) === String(left._id)).length === 0, 'no reminder for a group I left');

    // --- My plans and Turn off all ---
    const list = (await call('GET', '/api/plans', tme)).data.plans;
    const starts = list.filter((p) => p.start).map((p) => new Date(p.start).getTime());
    check(list.length >= 4 && starts.every((s, i) => i === 0 || starts[i - 1] <= s), `My plans lists them soonest first (${list.length})`);
    const off = await call('PUT', '/api/plans/all-reminders', tme, { off: true });
    const after = (await call('GET', '/api/plans', tme)).data.plans;
    check(off.data.timing === 'off' && after.every((p) => p.effectiveTiming === 'off') && after.length === list.length, '“Turn off all reminders” stops them all and keeps every plan');
    check((await call('PUT', `/api/plans/${p3.id}/reminders`, tother, { timing: 'off' })).status === 404, 'nobody else can change my reminders');

    // --- The page ---
    check(/My plans/.test(read('pages/MyPlans.jsx')) && /Turn off all reminders/.test(read('pages/MyPlans.jsx')) && /ReminderBell/.test(read('pages/MyPlans.jsx')), 'Me › My plans with a bell on each and “Turn off all reminders”');
    check(/Stop reminding me about this/.test(read('pages/Notifications.jsx')), 'every reminder has “Stop reminding me about this”');
    check(/Email me reminders/.test(read('components/NotificationSettings.jsx')) && /Morning of only/.test(read('components/NotificationSettings.jsx')), 'Settings: reminder timing and “Email me reminders” (off by default)');
    check(/PlanButton/.test(read('pages/Feed.jsx')) && /PlanButton/.test(read('pages/University.jsx')) && /PlanButton/.test(read('components/LivingMap.jsx')), 'Going / Remind me on posts, University events and map events');
    check(/timeZoneName: 'short'/.test(read('utils/time.js')), 'times show with their time zone');
  } finally {
    await Plan.deleteMany({ user: me._id });
    await Notification.deleteMany({ user: me._id, type: { $in: ['reminder', 'plan_changed'] } });
    await Interest.deleteMany({ post: { $in: posts } });
    await Post.deleteMany({ _id: { $in: posts } });
    await CampusEvent.deleteMany({ domain: DOMAIN });
    await University.deleteMany({ domain: DOMAIN });
    await User.updateOne({ _id: me._id }, saved);
    await mongoose.disconnect();
  }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
