// Feedback survey (shared/survey.json): anyone (even logged out) can answer four 1-10 sliders,
// multiple-choice questions, "Anything else?" and an optional screenshot, sent with the page and
// device. Admins get averages, counts per answer, every response and a CSV, and mark responses
// done. Run with the backend running:
//   node scripts/test-feedback.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const Feedback = require('../models/Feedback');
const User = require('../models/User');
const SURVEY = require('../../shared/survey.json');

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
  const text = await res.text();
  let data = {};
  try {
    data = JSON.parse(text);
  } catch {
    data = { text };
  }
  return { status: res.status, data, type: res.headers.get('content-type') || '' };
}
const device = { userAgent: 'TestBrowser/1.0', screen: '390x844', viewport: '390x700', language: 'en-US', mode: 'dark', touch: true };
const scores = (v) => Object.fromEntries(SURVEY.sliders.map((s) => [s.id, v]));

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const admin = await User.create({ email: `admin-${STAMP}@example.com`, password: 'x', name: 'Test Admin', role: 'admin' });
  const ta = jwt.sign({ id: admin._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const before = (await call('GET', '/api/feedback/admin/summary', ta)).data;
  try {
    // --- Sending ---
    const loggedOut = await call('POST', '/api/feedback', null, { scores: scores(9), choices: { tried: ['map', 'character'], device: ['phone'] }, message: `${STAMP} the bubbles are cute`, page: '/', device });
    check(loggedOut.status === 201, 'a logged-out visitor can answer the survey');
    const login = await call('POST', '/api/auth/login', null, { email: 'user13@seed.test', password: 'Password123' });
    const mine = await call('POST', '/api/feedback', login.data.token, { scores: scores(3), choices: { tried: ['map'], confused: ['menu'] }, message: `${STAMP} the post button did nothing`, page: '/post', device, screenshot: PNG });
    check(mine.status === 201, 'a logged-in user can answer it with a screenshot');
    const bare = await call('POST', '/api/feedback', 'not-a-token', { scores: scores(6), message: `${STAMP} bare` });
    check(bare.status === 201, 'only the sliders are required (an expired login counts as logged out)');

    check((await call('POST', '/api/feedback', null, { scores: { ...scores(5), ease: 0 } })).status === 400, 'a slider below 1 is rejected');
    check((await call('POST', '/api/feedback', null, { scores: { ...scores(5), look: 11 } })).status === 400, 'a slider above 10 is rejected');
    check((await call('POST', '/api/feedback', null, { scores: { ease: 5 } })).status === 400, 'every slider is needed');
    check((await call('POST', '/api/feedback', null, { scores: scores(5), choices: { tried: ['hacking'] } })).status === 400, 'answers must come from the survey');
    check((await call('POST', '/api/feedback', null, { scores: scores(5), message: `${STAMP} x`, screenshot: 'data:image/png;base64,AAAA' })).status === 400, 'a screenshot that is not a real picture is rejected');

    const saved = await Feedback.findById(mine.data.id).lean();
    check(String(saved.user) !== 'null' && saved.page === '/post' && saved.device.screen === '390x844' && saved.device.touch === true, 'it is saved with who sent it, the page and the device');
    check(saved.scores?.ease === 3 && saved.choices?.confused?.[0] === 'menu', 'with the slider values and answers');
    check(Boolean(saved.screenshot), 'and the screenshot');

    // --- Admins: list, summary, CSV ---
    check((await call('GET', '/api/feedback/admin', login.data.token)).status === 403, 'only admins can read feedback');
    check((await call('GET', '/api/feedback/admin/summary', login.data.token)).status === 403, 'and the results');
    check((await call('GET', '/api/feedback/admin/csv')).status === 401, 'the CSV needs a login');
    const list = await call('GET', '/api/feedback/admin?status=new', ta);
    const ours = (list.data.feedback || []).filter((f) => (f.message || '').includes(STAMP));
    check(ours.length === 3, `admins see each response (${ours.length})`);
    const fromTaylor = ours.find((f) => f.id === mine.data.id);
    check(fromTaylor?.from?.name === 'Taylor Nguyen' && fromTaylor.scores.look === 3 && fromTaylor.choices.tried.includes('map'), 'each shows who sent it, the sliders and the answers');

    const sum = (await call('GET', '/api/feedback/admin/summary', ta)).data;
    check(sum.total === before.total + 3, `the summary counts the responses (${sum.total})`);
    if (before.total === 0) check(sum.averages.ease === 6, `averages per slider ((9+3+6)/3 = ${sum.averages.ease})`);
    check(sum.counts.tried.map === before.counts.tried.map + 2 && sum.counts.device.phone === before.counts.device.phone + 1, 'and how many picked each answer');

    const csv = await call('GET', '/api/feedback/admin/csv', ta);
    check(csv.status === 200 && /text\/csv/.test(csv.type), 'admins can download a CSV');
    const text = csv.data.text || '';
    check(/"ease","look","again","uni","tried"/.test(text) && text.includes(`${STAMP} the post button did nothing`) && text.includes('"map; character"'), 'with one row per response and every answer');
    const evil = await call('POST', '/api/feedback', null, { scores: scores(5), message: `=HYPERLINK("x") ${STAMP}` });
    const csv2 = (await call('GET', '/api/feedback/admin/csv', ta)).data.text || '';
    check(evil.status === 201 && csv2.includes(`"'=HYPERLINK(""x"") ${STAMP}"`), 'text that looks like a formula is made safe for spreadsheets');

    const done = await call('PATCH', `/api/feedback/admin/${mine.data.id}`, ta, { done: true });
    check(done.status === 200 && done.data.status === 'done', 'an admin can mark a response done');
    check((await call('PATCH', `/api/feedback/admin/${mine.data.id}`, ta, { done: false })).data.status === 'new', 'and reopen it');

    // --- The page ---
    const button = read('components/FeedbackButton.jsx');
    check(/<FeedbackButton \/>/.test(read('App.jsx')), 'the survey can be opened on every page, logged in or not');
    const nav = read('components/SideNav.jsx');
    check((nav.match(/onClick=\{openFeedback\}/g) || []).length === 2 && /aria-label="More"/.test(nav), 'Feedback is its own menu item: desktop side menu and phone top bar');
    check(!/fixed right-0/.test(button), 'nothing floats over the page');
    check(/openFeedback/.test(read('pages/Me.jsx')), 'and from Me > Send feedback');
    check(/type="range"/.test(button) && /SURVEY\.choices/.test(button) && /Anything else\?/.test(button) && /Add a screenshot/.test(button), 'sliders, multiple choice, “Anything else?” and a screenshot');
    const adm = read('components/AdminFeedback.jsx');
    check(/Average/.test(adm) && /Download CSV/.test(adm) && /figcaption/.test(adm), 'the Admin page shows averages, charts and a CSV download');
  } finally {
    await Feedback.deleteMany({ message: { $regex: STAMP } });
    await User.deleteOne({ _id: admin._id });
    await mongoose.disconnect();
  }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
