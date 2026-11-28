// "Go together": a post can be tagged with a campus event from my own university's calendar,
// each event shows how many plans it has, and Find > University > Go together lists them.
// Run with the backend running:
//   node scripts/test-go-together.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const University = require('../models/University');
const CampusEvent = require('../models/CampusEvent');
const Post = require('../models/Post');
const User = require('../models/User');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
const DOMAIN = `together-test-${Date.now()}.edu`;
const OTHER = `together-other-${Date.now()}.edu`;
const DAY = 24 * 3600e3;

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

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const [me, classmate, stranger] = await Promise.all(['user1@seed.test', 'user2@seed.test', 'user3@seed.test'].map((email) => User.findOne({ email }).lean()));
  const saved = [me, classmate, stranger].map((u) => ({ _id: u._id, verified: u.verified, universityDomain: u.universityDomain || '', university: u.university || '' }));
  const token = (u) => jwt.sign({ id: u._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const created = [];
  try {
    await University.create([
      { domain: DOMAIN, name: 'Together Test University', short: 'TTU', lat: 38.76, lng: -93.74, calendarFeeds: [{ url: 'https://example.edu/cal.ics', type: 'ical' }] },
      { domain: OTHER, name: 'Other Test University', short: 'OTU', lat: 38.76, lng: -93.74, calendarFeeds: [{ url: 'https://example.edu/o.ics', type: 'ical' }] },
    ]);
    await User.updateMany({ _id: { $in: [me._id, classmate._id] } }, { verified: true, universityDomain: DOMAIN, university: 'Together Test University' });
    await User.updateOne({ _id: stranger._id }, { verified: true, universityDomain: OTHER, university: 'Other Test University' });
    const start = new Date(Date.now() + 2 * DAY);
    const [event] = await CampusEvent.create([
      { domain: DOMAIN, feedUrl: 'https://example.edu/cal.ics', uid: `t-${Date.now()}`, title: 'Spring Concert on the Lawn', start, end: new Date(start.getTime() + 2 * 3600e3), location: 'Quad', cards: ['Music'], tags: ['music'] },
    ]);

    // Tag the event on a new post
    const res = await call('POST', '/api/posts', token(me), { category: 'Music', text: 'Going to the spring concert, anyone want to come?', mode: 'in-person', campusEventId: String(event._id) });
    check(res.status === 201, `a verified student can post about their university's event (${res.status} ${res.data.message || ''})`);
    if (res.data.id) created.push(res.data.id);
    // A slow AI check can hold a post for review; that's moderation's job, not this test's
    if (res.data.id) await Post.updateOne({ _id: res.data.id }, { status: 'live' });
    check(res.data.campusEvent?.title === 'Spring Concert on the Lawn' && res.data.campusEvent?.location === 'Quad', 'the post comes back tagged with the event');
    check(res.data.eventDate && new Date(res.data.eventDate).getTime() === start.getTime(), 'with no time picked, the post uses the event’s time');

    const elsewhere = await call('POST', '/api/posts', token(stranger), { category: 'Music', text: 'Me too', campusEventId: String(event._id) });
    check(elsewhere.status === 403, `a student at another university can't tag it (${elsewhere.status})`);
    const unknown = await call('POST', '/api/posts', token(me), { category: 'Music', text: 'Hm', campusEventId: String(new mongoose.Types.ObjectId()) });
    check(unknown.status === 400, `an event that isn't on the calendar is refused (${unknown.status})`);
    const bad = await call('POST', '/api/posts', token(me), { category: 'Music', text: 'Hm', campusEventId: 'nope' });
    check(bad.status === 400, `a made-up id is refused (${bad.status})`);

    // The events list counts plans; the Go together list shows them to classmates
    const list = await call('GET', '/api/campus-events?range=week', token(classmate));
    const listed = (list.data.events || []).find((e) => String(e.id) === String(event._id));
    check(listed?.plans === 1, `the event shows 1 plan to go together (${listed?.plans})`);
    const together = await call('GET', '/api/campus-events/together', token(classmate));
    check(together.status === 200 && together.data.plans.some((p) => String(p.id) === String(res.data.id)), 'a classmate sees the plan under Go together');
    const one = await call('GET', `/api/campus-events/together?event=${event._id}`, token(classmate));
    check(one.data.plans.length === 1 && one.data.plans[0].campusEvent.title === 'Spring Concert on the Lawn', 'and can see the plans for just that event');
    const theirs = await call('GET', '/api/campus-events/together', token(stranger));
    check(!theirs.data.plans.some((p) => String(p.id) === String(res.data.id)), 'students at other universities don’t see it');

    // Closed plans aren't listed
    await Post.updateOne({ _id: res.data.id }, { closed: true });
    const after = await call('GET', '/api/campus-events/together', token(classmate));
    check(!after.data.plans.some((p) => String(p.id) === String(res.data.id)), 'a closed plan drops off the list');

    // Frontend
    const uni = read('pages/University.jsx');
    check(/Go together/.test(uni) && /\/api\/campus-events\/together/.test(uni), 'University has a Go together tab that loads the plans');
    check(/plans to go together/.test(uni), 'each event says how many plans it has');
    check(/campusEvent:/.test(read('utils/campusDraft.js')) && /campusEventId: campusEvent\.id/.test(read('pages/Feed.jsx')), 'Go together drafts a post tagged with the event');
    check(/CampusEventTag/.test(read('pages/Feed.jsx')), 'posts show the event they’re about');
  } finally {
    await Post.deleteMany({ _id: { $in: created } });
    await CampusEvent.deleteMany({ domain: { $in: [DOMAIN, OTHER] } });
    await University.deleteMany({ domain: { $in: [DOMAIN, OTHER] } });
    for (const s of saved) await User.updateOne({ _id: s._id }, { verified: s.verified, universityDomain: s.universityDomain, university: s.university });
    await mongoose.disconnect();
  }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
