// The first-time walkthrough: shown once per account (after setup), saved on the account, never
// asks for taps and never blocks the page, Esc / Skip end it, Replay from Settings and About.
// Backend must be running:
//   node scripts/test-tour.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};
async function call(method, url, token, body) {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const user = await User.create({ email: `tour-${Date.now()}@example.com`, password: 'x', name: 'Tour Tester' });
  const t = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  try {
    // --- Saved on the account ---
    check((await call('GET', '/api/users/me', t)).data.tourDoneAt === null, 'a new account hasn’t had the tour');
    const done = await call('PUT', '/api/users/me/tour', t, { done: true });
    check(done.status === 200 && done.data.tourDoneAt, 'finishing or skipping it is saved on the account');
    check(Boolean((await call('GET', '/api/users/me', t)).data.tourDoneAt), 'so it isn’t shown again (on any device)');
    check((await call('PUT', '/api/users/me/tour', t, { done: false })).data.tourDoneAt === null, 'it can be reset');

    // --- The tour itself ---
    const tour = read('components/Tour.jsx');
    const steps = [...tour.matchAll(/\{\s*page: '(\w+)',\s*title: '([^']+)'/g)].map((m) => m[1]);
    check(steps.join(',') === 'profile,interests,myuniversity,cards,home', `it opens Profile, Skills, University, Cards, then the map (${steps.join(', ')})`);
    check(/This is you: your name, photo-free stick figure and where you are\./.test(tour), 'step 1: your profile');
    check(/Add what you’re into or good at\. We use it to show you plans that fit\./.test(tour), 'step 2: skills & interests');
    check(/Verify your school email to post and get the badge/.test(tour) && /link its calendar/.test(tour), 'step 3: your university');
    check(/Browse by category/.test(tour) && /Tap anything that looks fun/.test(tour), 'step 4: cards and the map');
    check(/You’re all set!/.test(tour) && /Done/.test(tour), 'the last screen: You’re all set!, with Done');
    check(/Next/.test(tour) && /Back/.test(tour) && /Skip/.test(tour) && /e\.key === 'Escape'/.test(tour), 'Next / Back / Skip, and Esc skips');
    check(/onNavigate\(TOUR_STEPS\[step\]\.page\)/.test(tour), 'it opens each page for you');
    const css = read('components/Tour.css');
    check(/\.gp-tour \{[^}]*pointer-events: none/.test(css) && /\.gp-tour-card \{[^}]*pointer-events: auto/.test(css), 'it never blocks the page: only the tip card takes clicks');
    check(/var\(--surface\)/.test(css) && /var\(--primary\)/.test(css) && /prefers-reduced-motion/.test(css), 'theme colours (every theme, light and dark) and reduced motion');
    check(/@media \(min-width: 640px\)/.test(css) && /76px/.test(css), 'on phones the tip sits above the tab bar; on desktop in the corner');

    // --- When it shows, and Replay ---
    const app = read('App.jsx');
    check(/if \(!res\.data\.tourDoneAt\) setTourOpen\(true\)/.test(app) && /\/api\/users\/me\/tour/.test(app), 'shown once, after setup, until finished or skipped');
    check(/!setupLocked && !uniOnboarding && <Tour/.test(app), 'never in the middle of setup');
    check(/startTour/.test(read('pages/Settings.jsx')) && /Replay the tour/.test(read('pages/Settings.jsx')), 'Replay the tour in Settings');
    check(/startTour/.test(read('pages/About.jsx')) && /Replay the tour/.test(read('pages/About.jsx')), 'and on the About page');
    // A new account stays in setup until Finish is pressed (setup.done turns true at the first skill)
    const appSrc = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', '..', 'frontend', 'src', 'App.jsx'), 'utf8');
    check(/setupMode=\{setupLocked \|\| inSetup\}/.test(appSrc), 'a brand-new account keeps "Finish setup" after adding its first skill, so the university step and the tour follow');
  } finally {
    await User.deleteOne({ _id: user._id });
    await mongoose.disconnect();
  }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
