// Task: Change password + manual location (Settings). Run with the backend running:
//   node scripts/test-settings.js
// Uses a throwaway account that is deleted at the end.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const User = require('../models/User');

const API = process.env.API || 'http://localhost:5000';
const EMAIL = `settings-test-${Date.now()}@example.com`;
const OLD = 'Password123';
const NEW = 'BetterPass456';

async function call(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  try {
    const signup = await call('POST', '/api/auth/signup', null, { email: EMAIL, password: OLD, name: 'Settings Tester' });
    const token = signup.data.token;
    check(Boolean(token), 'throwaway account created');
    const change = (body) => call('PUT', '/api/auth/password', token, body);

    // --- Change password ---
    check((await call('PUT', '/api/auth/password', null, { currentPassword: OLD, newPassword: NEW })).status === 401, 'changing the password needs to be logged in');
    const missing = await change({ newPassword: NEW });
    check(missing.status === 400 && /current password/i.test(missing.data.message), 'the current password is required');
    const wrong = await change({ currentPassword: 'NotMyPass1', newPassword: NEW });
    check(wrong.status === 400 && wrong.data.code === 'WRONG_PASSWORD', 'a wrong current password is refused with a clear message (400, so the user stays logged in)');
    for (const [weak, why] of [['short1A', 'too short'], ['alllowercase1', 'no capital'], ['ALLUPPER123', 'no lowercase'], ['NoNumbersHere', 'no number']]) {
      const r = await change({ currentPassword: OLD, newPassword: weak });
      check(r.status === 400 && /capital letter/.test(r.data.message), `a weak new password is refused (${why})`);
    }
    const same = await change({ currentPassword: OLD, newPassword: OLD });
    check(same.status === 400 && /different/.test(same.data.message), 'the new password must differ from the current one');

    const ok = await change({ currentPassword: OLD, newPassword: NEW });
    check(ok.status === 200 && /changed/.test(ok.data.message), 'a correct change succeeds with a success message');
    const stored = await User.findOne({ email: EMAIL }).select('password').lean();
    check(/^\$2[aby]\$10\$/.test(stored.password) && !stored.password.includes(NEW), 'the new password is stored as a bcrypt hash');
    check((await call('POST', '/api/auth/login', null, { email: EMAIL, password: OLD })).status === 401, 'the old password no longer works');
    check(Boolean((await call('POST', '/api/auth/login', null, { email: EMAIL, password: NEW })).data.token), 'the new password works');

    // --- Location ---
    const loc = (body) => call('PUT', '/api/users/me/location', token, body);
    check((await loc({ country: 'United States', state: 'Missouri' })).status === 400, 'location needs a city');
    check((await loc({ country: 'United States', state: 'Missouri', city: 'Warrensburg', lat: 'north', lng: 1 })).status === 400, 'a bad coordinate is refused');
    const saved = await loc({ country: 'United States', state: 'Missouri', city: 'Warrensburg', lat: 38.7628, lng: -93.736 });
    check(saved.status === 200 && saved.data.city === 'Warrensburg' && saved.data.hasCoordinates === true, 'a picked city is saved with its coordinates');
    const me = await call('GET', '/api/users/me', token);
    check(me.data.city === 'Warrensburg' && me.data.state === 'Missouri' && me.data.lat === 38.7628, 'the profile shows the new location');
    const noCoords = await loc({ country: 'United States', state: 'Missouri', city: 'Somewhere Small' });
    check(noCoords.status === 200 && noCoords.data.hasCoordinates === false, 'a city without coordinates clears the old ones (no wrong distances)');
  } finally {
    await User.deleteMany({ email: EMAIL });
    await mongoose.disconnect();
  }

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
