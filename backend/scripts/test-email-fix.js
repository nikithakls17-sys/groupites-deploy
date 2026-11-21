// Task: email typo fixes. Run with the backend running:
//   node scripts/test-email-fix.js
// 1. scripts/fix-email.js changes an account's email without losing its data
// 2. Settings > University email: verify a different university email
// 3. Sign-up's "Did you mean ...@ucmo.edu?"
// Uses throwaway accounts that are removed at the end.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const User = require('../models/User');
const Post = require('../models/Post');
const { fixEmail } = require('./fix-email');
const { hashCode } = require('../utils/verification');
const { isConfigured: emailConfigured } = require('../utils/email');

const API = process.env.API || 'http://localhost:5000';
const PASSWORD = 'Password123';
const STAMP = Date.now();
const mail = (name, domain) => `emailfix-${name}-${STAMP}@${domain}`;

async function call(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (email) => (await call('POST', '/api/auth/login', null, { email, password: PASSWORD })).data.token;

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const hash = await bcrypt.hash(PASSWORD, 10);
  const made = [];
  const person = async (email, extra = {}) => {
    const u = await User.create({ email, password: hash, name: 'Email Fix Tester', interests: ['Hiking'], ...extra });
    made.push(u._id);
    return u;
  };
  try {
    // --- 1. The one-time fix script ---
    const typo = await person(mail('typo', 'umco.edu'), { verified: true, universityDomain: 'umco.edu' });
    const post = await Post.create({ author: typo._id, category: 'Outdoors', text: `Fix script keeps my post ${STAMP}` });
    const fixed = await fixEmail(typo.email, mail('typo', 'ucmo.edu'));
    check(fixed.ok && fixed.user.email === mail('typo', 'ucmo.edu'), 'fix-email changes the address');
    check(fixed.user.verified === false, '...and marks the account not verified');
    check(String((await Post.findById(post._id).lean()).author) === String(typo._id), '...without touching their posts');
    check((await User.findById(typo._id).lean()).interests.join() === 'Hiking', '...or their profile');
    check(Boolean(await login(mail('typo', 'ucmo.edu'))), 'they can log in with the new address and the same password');
    const taken = await person(mail('taken', 'ucmo.edu'));
    const clash = await fixEmail(mail('typo', 'ucmo.edu'), taken.email);
    check(!clash.ok && /already uses/.test(clash.message), "it refuses an address another account uses (nothing changed)");
    check(!(await fixEmail(mail('nobody', 'umco.edu'), mail('x', 'ucmo.edu'))).ok, 'it refuses an account that does not exist');

    // --- 2. Verify a different university email (Settings > University email) ---
    const gmailEmail = mail('student', 'gmail.com');
    const student = await person(gmailEmail);
    const t = await login(gmailEmail);
    const me = await call('GET', '/api/users/me', t);
    check(me.data.verification?.canVerify === false && me.data.verification?.canVerifyOther === true, 'a gmail account can verify a different university email');

    const notUni = await call('POST', '/api/auth/verify/email', t, { email: mail('student', 'example.com') });
    check(notUni.status === 400 && notUni.data.code === 'NOT_UNIVERSITY_EMAIL', 'a non-university email is refused');
    const typoed = await call('POST', '/api/auth/verify/email', t, { email: mail('student', 'umco.edu') });
    check(typoed.status === 400 && typoed.data.suggestions?.[0] === mail('student', 'ucmo.edu') && /Did you mean/.test(typoed.data.message), 'a typo gets "Did you mean ...@ucmo.edu?"');
    const usedByOther = await call('POST', '/api/auth/verify/email', t, { email: taken.email });
    check(usedByOther.status === 409 && usedByOther.data.code === 'EMAIL_TAKEN', "an email another account uses is refused");

    const newEmail = mail('student', 'ucmo.edu');
    if (emailConfigured()) {
      // Brevo is set up here: don't email a made-up address; plant the pending code directly
      await User.updateOne({ _id: student._id }, { verifyCode: { email: newEmail, sentAt: new Date(Date.now() - 120000) } });
      console.log('(email is configured, so the code is not really sent)');
    } else {
      const sent = await call('POST', '/api/auth/verify/email', t, { email: newEmail.toUpperCase() });
      check(sent.status === 200 && sent.data.email === newEmail && sent.data.university === 'University of Central Missouri', 'a code is sent to the university email (printed in the backend console without Brevo)');
    }
    const pending = await User.findById(student._id).select('+verifyCode email').lean();
    check(pending.email === gmailEmail && pending.verifyCode?.email === newEmail, 'the old email stays until the code is entered');
    check(Boolean(await login(gmailEmail)), '...so they still log in with it meanwhile');

    await User.updateOne(
      { _id: student._id },
      { 'verifyCode.hash': hashCode(student._id, '424242'), 'verifyCode.expiresAt': new Date(Date.now() + 600000), 'verifyCode.attempts': 0 }
    );
    const wrong = await call('POST', '/api/auth/verify', t, { code: '000000' });
    check(wrong.status === 400 && (await User.findById(student._id).lean()).email === gmailEmail, 'a wrong code changes nothing');
    const ok = await call('POST', '/api/auth/verify', t, { code: '424242' });
    check(ok.status === 200 && ok.data.email === newEmail && ok.data.university === 'University of Central Missouri', 'the right code verifies them');
    const after = await User.findById(student._id).lean();
    check(after.email === newEmail && after.verified && after.universityDomain === 'ucmo.edu', 'their email is now the university email, verified');
    check(!(await login(gmailEmail)) && Boolean(await login(newEmail)), 'they log in with the new email (same password)');
    const meAfter = await call('GET', '/api/users/me', t);
    check(meAfter.data.verified === true && meAfter.data.email === newEmail && meAfter.data.verification?.canVerifyOther === false, 'Settings shows the verified email');

    // --- 3. Sign-up "Did you mean ...?" ---
    const sug = (e) => call('GET', `/api/auth/email-suggestions?email=${encodeURIComponent(e)}`);
    check((await sug('nxa24680@umco.edu')).data.suggestions?.[0] === 'nxa24680@ucmo.edu', 'umco.edu suggests ucmo.edu first');
    check((await sug('a@harvrad.edu')).data.suggestions?.[0] === 'a@harvard.edu', 'harvrad.edu suggests harvard.edu');
    check((await sug('a@ucmo.edu')).data.suggestions.length === 0, 'a real university email gets no suggestion');
    check((await sug('a@gmail.com')).data.suggestions.length === 0, 'gmail gets no suggestion');
    check((await sug('not an email')).status === 200 && (await sug('not an email')).data.suggestions.length === 0, 'junk input is handled');
  } finally {
    await Post.deleteMany({ author: { $in: made } });
    await User.deleteMany({ $or: [{ _id: { $in: made } }, { email: new RegExp(`^emailfix-.*-${STAMP}@`) }] });
    await mongoose.disconnect();
  }

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
