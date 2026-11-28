// Task: "At Your University" feed. Run with the backend running (and npm run seed):
//   node scripts/test-university-feed.js
// Viewer: user13 (Taylor, verified at UCM / ucmo.edu). Test users and posts are removed at the end.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const User = require('../models/User');
const Post = require('../models/Post');

const API = process.env.API || 'http://localhost:5000';
const DAY = 24 * 60 * 60 * 1000;
const STAMP = Date.now();

async function call(path, token) {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (n) =>
  (
    await fetch(`${API}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `user${n}@seed.test`, password: 'Password123' }),
    }).then((r) => r.json())
  ).token;

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const users = [];
  try {
    const person = async (fields) => {
      const u = await User.create({ email: `uni-feed-${users.length}-${STAMP}@example.com`, password: 'x', name: 'Uni Feed Tester', ...fields });
      users.push(u._id);
      return u._id;
    };
    const ucm = { verified: true, university: 'University of Central Missouri', universityDomain: 'ucmo.edu' };
    const classmate = await person(ucm);
    const typedOnly = await person({ verified: false, university: 'University of Central Missouri' }); // typed it, never verified
    const otherUni = await person({ verified: true, university: 'University of Missouri - Kansas City', universityDomain: 'umkc.edu' });

    const post = async (author, text, fields = {}) =>
      String((await Post.create({ author, category: 'Outdoors', text: `${text} ${STAMP}`, ...fields }))._id);
    const inFive = await post(classmate, 'Event in five days', { eventDate: new Date(Date.now() + 5 * DAY) });
    const tomorrow = await post(classmate, 'Event tomorrow', { eventDate: new Date(Date.now() + DAY) });
    const undated = await post(classmate, 'Anytime study group');
    const past = await post(classmate, 'Event last week', { eventDate: new Date(Date.now() - 7 * DAY) });
    const closed = await post(classmate, 'Full event', { eventDate: new Date(Date.now() + 2 * DAY), closed: true });
    const fake = await post(typedOnly, 'From someone who only typed UCM', { eventDate: new Date(Date.now() + 3 * DAY) });
    const elsewhere = await post(otherUni, 'At another university', { eventDate: new Date(Date.now() + 3 * DAY) });

    const t13 = await login(13);
    const feed = await call('/api/search/university', t13);
    const ids = (feed.data.posts || []).map((p) => String(p.id));
    check(feed.status === 200 && feed.data.university === 'University of Central Missouri', 'a verified student gets the feed for their university');
    // Only this test's posts (other UCM students may have posts too)
    const mine = ids.filter((id) => [inFive, tomorrow, undated, past].includes(id));
    check(mine.indexOf(tomorrow) === 0 && mine.indexOf(inFive) === 1, 'upcoming events come first, soonest at the top');
    check(ids.includes(undated) && ids.indexOf(undated) > ids.indexOf(inFive), 'posts without a date come after the dated ones');
    check(!ids.includes(past) && !ids.includes(closed), 'past events and closed posts are left out');
    check(!ids.includes(fake), 'people who only typed the university name (not verified) are left out');
    check(!ids.includes(elsewhere), 'posts from another university are left out');
    check((feed.data.posts || []).every((p) => p.author.verified), 'every post is by a verified student');

    const t5 = await login(5);
    const notVerified = await call('/api/search/university', t5);
    check(notVerified.status === 403 && notVerified.data.code === 'NOT_VERIFIED', 'students who are not verified get 403');
  } finally {
    await Post.deleteMany({ author: { $in: users } });
    await User.deleteMany({ _id: { $in: users } });
    await mongoose.disconnect();
  }

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
