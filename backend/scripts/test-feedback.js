// The Feedback tab: anyone (even logged out) can send feedback with a rating, an optional screenshot,
// and the page and device; admins read it newest first and mark it done. Run with the backend running:
//   node scripts/test-feedback.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const Feedback = require('../models/Feedback');
const User = require('../models/User');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
const STAMP = `feedback-test-${Date.now()}`;
// A real 1x1 PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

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
const device = { userAgent: 'TestBrowser/1.0', screen: '390x844', viewport: '390x700', language: 'en-US', mode: 'dark', touch: true };

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const admin = await User.create({ email: `admin-${STAMP}@example.com`, password: 'x', name: 'Test Admin', role: 'admin' });
  const ta = jwt.sign({ id: admin._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  try {
    // --- Sending ---
    const loggedOut = await call('POST', '/api/feedback', null, { doing: `${STAMP} browsing the map`, message: 'The bubbles are cute!', rating: 5, page: '/', device });
    check(loggedOut.status === 201, 'a logged-out visitor can send feedback');
    const login = await call('POST', '/api/auth/login', null, { email: 'user13@seed.test', password: 'Password123' });
    const mine = await call('POST', '/api/feedback', login.data.token, { doing: `${STAMP} posting`, message: 'The post button did nothing', rating: 2, page: '/post', device, screenshot: PNG });
    check(mine.status === 201, 'a logged-in user can send feedback with a screenshot');
    const withBadToken = await call('POST', '/api/feedback', 'not-a-token', { message: `${STAMP} bad token still works`, rating: 3 });
    check(withBadToken.status === 201, 'an expired login does not stop feedback (it counts as logged out)');

    check((await call('POST', '/api/feedback', null, { message: `${STAMP} x`, rating: 0 })).status === 400, 'a rating below 1 is rejected');
    check((await call('POST', '/api/feedback', null, { message: `${STAMP} x`, rating: 6 })).status === 400, 'a rating above 5 is rejected');
    check((await call('POST', '/api/feedback', null, { message: `${STAMP} x` })).status === 400, 'a rating is required');
    check((await call('POST', '/api/feedback', null, { rating: 4 })).status === 400, 'some words are required');
    check((await call('POST', '/api/feedback', null, { message: `${STAMP} x`, rating: 4, screenshot: 'data:image/png;base64,AAAA' })).status === 400, 'a screenshot that is not a real picture is rejected');

    const saved = await Feedback.findById(mine.data.id).lean();
    check(String(saved.user) !== 'null' && saved.page === '/post' && saved.device.screen === '390x844' && saved.device.touch === true, 'it is saved with who sent it, the page and the device');
    check(Boolean(saved.screenshot), 'the screenshot is saved');
    check((await Feedback.findById(loggedOut.data.id).lean()).user === null, 'logged-out feedback has no user');

    // --- Admins ---
    check((await call('GET', '/api/feedback/admin', login.data.token)).status === 403, 'only admins can read feedback');
    check((await call('GET', '/api/feedback/admin')).status === 401, 'reading feedback needs a login');
    const list = await call('GET', '/api/feedback/admin?status=new', ta);
    const ours = (list.data.feedback || []).filter((f) => `${f.doing}${f.message}`.includes(STAMP));
    check(ours.length === 3, `admins see the new feedback (${ours.length})`);
    const times = list.data.feedback.map((f) => new Date(f.createdAt).getTime());
    check(times.every((t, i) => i === 0 || times[i - 1] >= t), 'newest first');
    const fromTaylor = ours.find((f) => f.id === mine.data.id);
    check(fromTaylor?.from?.name === 'Taylor Nguyen' && fromTaylor.rating === 2 && fromTaylor.device.userAgent === 'TestBrowser/1.0', 'each shows the rating, who sent it and the device');
    check(ours.find((f) => f.id === loggedOut.data.id)?.from === null, 'logged-out feedback shows as a visitor');

    const done = await call('PATCH', `/api/feedback/admin/${mine.data.id}`, ta, { done: true });
    check(done.status === 200 && done.data.status === 'done', 'an admin can mark it done');
    const after = await call('GET', '/api/feedback/admin?status=new', ta);
    check(!after.data.feedback.some((f) => f.id === mine.data.id), 'done feedback leaves the New list');
    const doneList = await call('GET', '/api/feedback/admin?status=done', ta);
    check(doneList.data.feedback.find((f) => f.id === mine.data.id)?.doneBy === admin.email, 'and shows in Done, with who marked it');
    check((await call('PATCH', `/api/feedback/admin/${mine.data.id}`, ta, { done: false })).data.status === 'new', 'it can be reopened');
    check((await call('PATCH', '/api/feedback/admin/nope', ta, { done: true })).status === 404, 'unknown feedback: 404');

    // --- The page ---
    const button = read('components/FeedbackButton.jsx');
    check(/<FeedbackButton \/>/.test(read('App.jsx')) && !/isLoggedIn && <FeedbackButton/.test(read('App.jsx')), 'the Feedback tab is on every page, logged in or not');
    check(/What were you doing\?/.test(button) && /What went wrong, or what did you like\?/.test(button) && /Rating from 1 to 5/.test(button) && /Add a screenshot/.test(button), 'the form asks what you were doing, what happened, a 1-5 rating and an optional screenshot');
    check(/deviceInfo\(\)/.test(button) && /window\.location\.pathname/.test(button), 'it sends the page and device info');
    check(/<AdminFeedback/.test(read('pages/Admin.jsx')) && /Mark done/.test(read('components/AdminFeedback.jsx')), 'admins see it on the Admin page and can mark it done');
  } finally {
    await Feedback.deleteMany({ $or: [{ doing: { $regex: STAMP } }, { message: { $regex: STAMP } }] });
    await User.deleteOne({ _id: admin._id });
    await mongoose.disconnect();
  }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
