// Task: Meet-up safety. Run with the backend running (and npm run seed):
//   node scripts/test-safety.js
// Checks the data the safety notice and badges rely on, that Report / Block work from a post's
// author, and that the frontend shows the notice before joining in-person posts.
const fs = require('node:fs');
const path = require('node:path');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');

async function call(method, p, token, body) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (n) => (await call('POST', '/api/auth/login', null, { email: `user${n}@seed.test`, password: 'Password123' })).data.token;
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  const t5 = await login(5);

  // --- Posts and profiles say whether the person is a verified student ---
  let posts = [];
  for (const category of ['Outdoors', 'Entertainment', 'Sports & Fitness', 'Gaming', 'Food & Cooking']) {
    posts = posts.concat((await call('GET', `/api/posts?category=${encodeURIComponent(category)}`, t5)).data.posts || []);
  }
  check(posts.length > 0 && posts.every((p) => typeof p.author?.verified === 'boolean'), 'every feed post says whether its author is a verified student');
  check(posts.every((p) => ['in-person', 'online'].includes(p.mode)), 'every post says if it is in person (gets the Meet safely reminder) or online');
  const inPerson = posts.find((p) => p.mode === 'in-person' && p.author);
  check(Boolean(inPerson), 'there is an in-person post to try');

  const profile = await call('GET', `/api/users/${inPerson.author.id}`, t5);
  check(typeof profile.data.verified === 'boolean', 'profiles say whether the person is a verified student');
  const taylor = (await call('GET', '/api/search?q=Taylor%20Nguyen&type=people', t5)).data.people?.[0];
  check(taylor?.verified === true, 'a verified student (Taylor) is shown as verified');

  // --- Report / Block from a post's author (the notice links to their profile) ---
  const report = await call('POST', `/api/reports/${inPerson.author.id}`, t5, { reason: 'spam', details: 'safety test' });
  check([200, 201].includes(report.status), 'Report works for a post author');
  const block = await call('POST', `/api/blocks/${inPerson.author.id}`, t5);
  check([200, 201].includes(block.status), 'Block works for a post author');
  const hidden = (await call('GET', `/api/posts/${inPerson.id}`, t5)).status;
  check(hidden === 404, "after blocking, their posts disappear for me");
  check([200, 204].includes((await call('DELETE', `/api/blocks/${inPerson.author.id}`, t5)).status), 'Unblock works (test cleans up)');

  // --- The frontend shows the notice before joining in-person posts ---
  const button = read('components/InterestedButton.jsx');
  check(/inPerson && !safetyOpen/.test(button) && /<MeetSafelyNotice/.test(button), 'Interested shows the safety notice first on in-person posts');
  const notice = read('components/MeetSafely.jsx');
  check(/public place/i.test(notice) && /tell a friend/i.test(notice) && /Report or Block/i.test(notice), 'the notice says: meet in public, tell a friend, use Report / Block');
  check(/VerifiedBadge verified=\{authorVerified\} showUnverified/.test(notice), 'the notice says whether the poster is a verified student');
  const feed = read('pages/Feed.jsx');
  check(/!isOnline && !isMine && author &&[\s\S]{0,40}<MeetSafelyReminder/.test(feed), 'in-person posts show the Meet safely reminder');
  check(/inPerson=\{!isOnline\}/.test(feed), 'posts tell the Interested button when they are in person');

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
