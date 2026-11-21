// Settings redesign + dark mode for every theme. Run with the backend running:
//   node scripts/test-appearance.js
// Uses a throwaway account that is removed at the end.
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const User = require('../models/User');
const { themes } = require('../../shared/themes.json');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const EMAIL = `appearance-${Date.now()}@example.com`;

async function call(method, p, token, body) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  try {
    const t = (await call('POST', '/api/auth/signup', null, { email: EMAIL, password: 'Password123', name: 'Appearance Tester' })).data.token;
    const me = async () => (await call('GET', '/api/users/me', t)).data;

    // --- Light / dark / system, saved on the account ---
    check((await call('PUT', '/api/users/me/theme', t, { mode: 'dark' })).data.mode === 'dark', 'dark mode is saved on the account');
    check((await me()).themeMode === 'dark', '...and comes back with the profile (follows you to other browsers)');
    const both = await call('PUT', '/api/users/me/theme', t, { theme: 'blush', mode: 'system' });
    check(both.data.theme === 'blush' && both.data.mode === 'system', 'theme and "Match my device" can be saved together');
    check((await call('PUT', '/api/users/me/theme', t, { theme: 'classic' })).data.mode === 'system', 'changing the theme keeps the mode');
    check((await call('PUT', '/api/users/me/theme', t, { mode: 'dim' })).status === 400, 'an unknown mode is refused');
    check((await call('PUT', '/api/users/me/theme', t, {})).status === 400, 'an empty change is refused');

    // The old Espresso theme is now Warm Latte in dark mode
    await User.updateOne({ email: EMAIL }, { theme: 'espresso', themeMode: '' });
    const legacy = await call('PUT', '/api/users/me/theme', t, { theme: 'espresso' });
    check(legacy.data.theme === 'latte' && legacy.data.mode === 'dark', 'an old "Espresso" pick becomes Warm Latte + dark');
    check(!themes.some((th) => th.id === 'espresso'), 'Espresso is no longer a separate theme');
    const themeJs = read('utils/theme.js');
    check(/wasDarkTheme = \(id\) => id === 'espresso'/.test(themeJs), 'browsers that had Espresso switch to Latte + dark too');

    // --- Every theme has a dark version ---
    const css = read('index.css');
    const missing = themes.filter((th) => !css.includes(`[data-mode="dark"][data-theme="${th.id}"]`)).map((th) => th.id);
    check(missing.length === 0, `every theme has a dark version in index.css${missing.length ? ` (missing: ${missing.join(', ')})` : ''}`);

    // --- Dark mode lives in Settings, not the side menu ---
    check(!/DarkModeSwitch|onToggleDarkMode/.test(read('components/SideNav.jsx')), 'the side menu no longer has its own dark switch');
    const settings = read('pages/Settings.jsx');
    check(/role="radiogroup" aria-label="Light or dark"/.test(settings) && /MODES\.map/.test(settings), 'Settings > Appearance has Light / Dark / Match my device');
    check(/data-mode=\{mode\}/.test(settings), 'theme previews show the light or dark version you use');

    // --- Settings: one section at a time ---
    for (const id of ['email', 'password', 'location', 'appearance', 'privacy']) {
      check(new RegExp(`id: '${id}'`).test(settings), `Settings has a "${id}" section in its menu`);
    }
    check(/sm:grid-cols-3/.test(read('components/LocationSettings.jsx')), 'Location: country, state and city sit in one row on wider screens');
    check(/sm:grid-cols-2/.test(read('components/ChangePassword.jsx')), 'Password: new and confirm sit side by side on wider screens');
  } finally {
    await User.deleteMany({ email: EMAIL });
    await mongoose.disconnect();
  }

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  // exitCode, not process.exit(): exiting while a request is still closing crashes Node on Windows
  process.exitCode = failed ? 1 : 0;
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
