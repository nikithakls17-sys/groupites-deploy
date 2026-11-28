// Undoing university verification (for demos and support): Settings > Remove university email and
// the Admin page's Reset verification. The account loses the badge and its university, can't post
// until verified again, keeps its posts, and the university email is freed for anyone to verify.
// Also: codes expire after 10 minutes and a new one can be asked for at most once a minute.
// Codes are sent in-process with email switched off, so no real email ever goes out.
// Backend must be running:
//   node scripts/test-unverify.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Post = require('../models/Post');

process.env.BREVO_API_KEY = ''; // never send real email from this test
process.env.EMAIL_FROM = '';
const { hashCode, sendCode, CODE_TTL_MS, RESEND_AFTER_MS } = require('../utils/verification');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
const STAMP = Date.now();
const UNI_EMAIL = `unverify-${STAMP}@ucmo.edu`;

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
const profile = { bio: 'Testing verification', city: 'Warrensburg', state: 'Missouri', country: 'United States', interests: ['music'], lat: 38.76, lng: -93.74 };
const token = (u) => jwt.sign({ id: u._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
// The code a user would have been emailed, planted directly (so no email is needed)
const plant = (id, code, email) =>
  User.updateOne({ _id: id }, { verifyCode: { hash: hashCode(id, code), expiresAt: new Date(Date.now() + 600000), attempts: 0, sentAt: new Date(Date.now() - 120000), ...(email && { email }) } });

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const [a, b, c] = await User.create([
    { email: `unverify-a-${STAMP}@example.com`, password: 'x', name: 'Ada Verify', ...profile },
    { email: `unverify-b-${STAMP}@example.com`, password: 'x', name: 'Bo Verify', ...profile },
    { email: `unverify-c-${STAMP}@example.com`, password: 'x', name: 'Cy Verify', ...profile },
  ]);
  const admin = await User.create({ email: `unverify-admin-${STAMP}@example.com`, password: 'x', name: 'Verify Admin', role: 'admin', ...profile });
  const posts = [];
  try {
    // --- A verifies a different (university) email, then removes it ---
    await plant(a._id, '424242', UNI_EMAIL);
    const ok = await call('POST', '/api/auth/verify', token(a), { code: '424242' });
    check(ok.status === 200 && ok.data.email === UNI_EMAIL, 'A verifies a university email (it becomes their login email)');
    const [post] = await Post.create([{ author: a._id, category: 'Music', text: `unverify test post ${STAMP}`, status: 'live' }]);
    posts.push(post._id);

    check((await call('DELETE', '/api/auth/verify')).status === 401, 'removing needs a login');
    const removed = await call('DELETE', '/api/auth/verify', token(a));
    check(removed.status === 200 && removed.data.freed === true && removed.data.email === a.email, `Remove university email works, and the old login email comes back (${removed.data.message})`);
    const after = await User.findById(a._id).lean();
    check(!after.verified && !after.university && !after.universityDomain && !after.verifiedAt, 'the account is no longer verified and has no university');
    check((await call('GET', `/api/users/${a._id}`, token(b))).data.verified === false, 'the badge is gone for everyone else');
    check(await Post.exists({ _id: post._id }), 'their posts stay');
    const blocked = await call('POST', '/api/posts', token(a), { category: 'Music', text: 'Can I still post?' });
    check(blocked.status === 403 && blocked.data.code === 'NOT_VERIFIED', 'they can’t create new posts until they verify again');
    check((await call('DELETE', '/api/auth/verify', token(a))).status === 409, 'removing twice says it isn’t verified');

    // --- The university email is free again: another account can verify it ---
    await plant(b._id, '515151', UNI_EMAIL);
    const bVerified = await call('POST', '/api/auth/verify', token(b), { code: '515151' });
    check(bVerified.status === 200 && bVerified.data.email === UNI_EMAIL, 'a new account can verify that university email');

    // --- Admin: find and reset ---
    check((await call('GET', `/api/admin/users?q=${STAMP}`, token(a))).status === 403, 'only admins can look up accounts');
    const found = await call('GET', `/api/admin/users?q=Bo Verify`, token(admin));
    const bRow = found.data.users?.find((u) => u.id === String(b._id));
    check(bRow?.verified === true && bRow.email === UNI_EMAIL, 'admins find accounts by name or email');
    const reset = await call('POST', `/api/admin/users/${b._id}/reset-verification`, token(admin));
    check(reset.status === 200 && reset.data.freed === true, 'Reset verification works on any account');
    check(!(await User.findById(b._id).lean()).verified, 'and the account is no longer verified');
    check((await call('POST', `/api/admin/users/${b._id}/reset-verification`, token(admin))).status === 409, 'resetting an unverified account says so');

    // --- The same account can verify again ---
    await plant(a._id, '626262', UNI_EMAIL);
    check((await call('POST', '/api/auth/verify', token(a), { code: '626262' })).status === 200, 'the same account can verify again later');

    // --- Codes: 10 minutes, a new one at most once a minute ---
    check(CODE_TTL_MS === 10 * 60000 && RESEND_AFTER_MS === 60000, 'codes last 10 minutes; resend at most once a minute');
    const cUser = await User.findById(c._id);
    const first = await sendCode(cUser, { otherEmail: `unverify-c-${STAMP}@ucmo.edu` });
    const saved = (await User.findById(c._id).select('+verifyCode').lean()).verifyCode;
    const ttl = new Date(saved.expiresAt) - new Date(saved.sentAt);
    check(first.sent === 'console' && Math.abs(ttl - 600000) < 2000, `a new code expires 10 minutes after it’s sent (${Math.round(ttl / 60000)} min)`);
    const again = await sendCode(await User.findById(c._id).select('+verifyCode'), { otherEmail: `unverify-c-${STAMP}@ucmo.edu` });
    check(again.status === 429 && /wait \d+ seconds/.test(again.error.message), `Resend code within a minute is refused (“${again.error?.message}”)`);
    await User.updateOne({ _id: c._id }, { 'verifyCode.expiresAt': new Date(Date.now() - 1000) });
    await User.updateOne({ _id: c._id }, { verifyCode: { ...saved, hash: hashCode(c._id, '777777'), expiresAt: new Date(Date.now() - 1000) } });
    const expired = await call('POST', '/api/auth/verify', token(c), { code: '777777' });
    check(expired.status === 400 && expired.data.code === 'CODE_EXPIRED', 'an expired code is refused');
    check(/within \$\{minutes\} minutes/.test(fs.readFileSync(path.join(__dirname, '..', 'utils', 'email.js'), 'utf8')) && /minutes = 10/.test(fs.readFileSync(path.join(__dirname, '..', 'utils', 'email.js'), 'utf8')), 'the email says 10 minutes');

    // --- The pages ---
    const ve = read('components/VerifyEmail.jsx');
    check(/Remove university email/.test(ve) && /Yes, remove it/.test(ve) && /axios\.delete\('\/api\/auth\/verify'/.test(ve), 'Settings › University email has Remove university email, with a confirm');
    check(/<AdminUsers/.test(read('pages/Admin.jsx')) && /Reset verification/.test(read('components/AdminUsers.jsx')) && /Yes, reset/.test(read('components/AdminUsers.jsx')), 'the Admin page has Reset verification on any account, with a confirm');
  } finally {
    await Post.deleteMany({ _id: { $in: posts } });
    await User.deleteMany({ _id: { $in: [a._id, b._id, c._id, admin._id] } });
    await mongoose.disconnect();
  }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
