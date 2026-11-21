// Task: University email verification + verified-only posting. Run with the backend running:
//   node scripts/test-verification.js
// Creates two throwaway accounts (a university email and a gmail) and removes them at the end.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const User = require('../models/User');
const Post = require('../models/Post');
const { hashCode } = require('../utils/verification');
const { universityForEmail } = require('../utils/universities');
const { isConfigured: emailConfigured } = require('../utils/email');

const API = process.env.API || 'http://localhost:5000';
const PASSWORD = 'Password123';
const STAMP = Date.now();
const UNI_EMAIL = `groupites-test-${STAMP}@ucmo.edu`;
const OTHER_EMAIL = `groupites-test-${STAMP}@gmail.com`;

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

// Sets a known code for a user, as if it had been emailed
const plantCode = (userId, code, extra = {}) =>
  User.updateOne(
    { _id: userId },
    { verifyCode: { hash: hashCode(userId, code), expiresAt: new Date(Date.now() + 10 * 60000), attempts: 0, sentAt: new Date(Date.now() - 120000), ...extra } }
  );

// Profile + one interest, so the setup check lets them post
const finishSetup = (userId) =>
  User.updateOne({ _id: userId }, { name: 'Verify Tester', bio: 'Testing', city: 'Warrensburg', state: 'Missouri', country: 'United States', interests: ['Hiking'] });

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  try {
    // --- Matching emails to universities (public university-domains-list dataset) ---
    check(universityForEmail('a@ucmo.edu')?.name === 'University of Central Missouri', 'ucmo.edu -> University of Central Missouri');
    check(universityForEmail('a@mail.ucmo.edu')?.domain === 'ucmo.edu', 'subdomains count (mail.ucmo.edu)');
    check(universityForEmail('a@gmail.com') === null && universityForEmail('nonsense') === null, 'gmail and junk are not universities');

    // --- Seed data: only user13 is verified ---
    const seeded = await User.find({ email: /@seed\.test$/ }).select('email verified').lean();
    const verifiedSeeds = seeded.filter((u) => u.verified && !/^user[1-4]@/.test(u.email)).map((u) => u.email); // 1-4 are test posters during npm test
    check(verifiedSeeds.length === 1 && verifiedSeeds[0] === 'user13@seed.test', 'only user13 (the demo login) is a verified seed account');

    // --- Not verified: can browse, can't post (enforced by the backend) ---
    const t5 = await login('user5@seed.test');
    const blocked = await call('POST', '/api/posts', t5, { category: 'Entertainment', text: 'I should not be able to post' });
    check(blocked.status === 403 && blocked.data.code === 'NOT_VERIFIED', 'an unverified user gets 403 NOT_VERIFIED when posting');
    check((await call('GET', '/api/posts?category=Entertainment', t5)).status === 200, '...but can still browse the feed');

    // --- Sign-up with a non-university email ---
    const other = await call('POST', '/api/auth/signup', null, { email: OTHER_EMAIL, password: PASSWORD, name: 'Other Tester' });
    check(other.status === 201 && other.data.verification?.needed === false, 'gmail sign-up works and needs no code');
    const otherMe = await call('GET', '/api/users/me', other.data.token);
    check(otherMe.data.verified === false && otherMe.data.verification?.canVerify === false, '...is not verified and cannot verify');
    const notUni = await call('POST', '/api/auth/verify/send', other.data.token);
    check(notUni.status === 400 && notUni.data.code === 'NOT_UNIVERSITY_EMAIL', '...asking for a code is refused (not a university email)');

    // --- Sign-up with a university email ---
    let uniToken;
    let uniUser;
    if (emailConfigured()) {
      // Brevo is set up here: don't email a made-up address. Create the account directly instead.
      console.log('(email is configured, so the account is created without sending a real email)');
      uniUser = await User.create({ email: UNI_EMAIL, password: await require('bcrypt').hash(PASSWORD, 10), name: 'Uni Tester' });
      uniToken = await login(UNI_EMAIL);
    } else {
      const signup = await call('POST', '/api/auth/signup', null, { email: UNI_EMAIL, password: PASSWORD, name: 'Uni Tester' });
      check(signup.status === 201 && signup.data.verification?.needed === true, 'university sign-up asks for a code');
      check(signup.data.verification?.university === 'University of Central Missouri', '...and names the university from the email');
      check(signup.data.verification?.sent === true, '...and the code was sent (printed in the backend console without Brevo)');
      uniToken = signup.data.token;
      uniUser = await User.findOne({ email: UNI_EMAIL }).select('+verifyCode').lean();
      check(Boolean(uniUser.verifyCode?.hash) && !/^\d{6}$/.test(uniUser.verifyCode.hash), 'only a hash of the code is stored, never the code');
      const again = await call('POST', '/api/auth/verify/send', uniToken);
      check(again.status === 429, 'asking for another code within a minute is refused');
    }
    const me = await call('GET', '/api/users/me', uniToken);
    check(me.data.verified === false && me.data.verification?.canVerify === true, 'before the code: not verified, can verify');

    check((await call('POST', '/api/auth/verify', uniToken, { code: 'abc' })).status === 400, 'a code that is not 6 digits is rejected');
    await plantCode(uniUser._id, '123456');
    const wrong = await call('POST', '/api/auth/verify', uniToken, { code: '654321' });
    check(wrong.status === 400 && wrong.data.code === 'WRONG_CODE' && /4 tries left/.test(wrong.data.message), 'a wrong code is rejected and says how many tries are left');

    await plantCode(uniUser._id, '123456', { attempts: 5 });
    const tooMany = await call('POST', '/api/auth/verify', uniToken, { code: '123456' });
    check(tooMany.status === 429 && tooMany.data.code === 'TOO_MANY_TRIES', 'after 5 wrong tries even the right code stops working');

    await plantCode(uniUser._id, '123456', { expiresAt: new Date(Date.now() - 1000) });
    const expired = await call('POST', '/api/auth/verify', uniToken, { code: '123456' });
    check(expired.status === 400 && expired.data.code === 'CODE_EXPIRED', 'an expired code is rejected');

    // The user typed another university on their profile before verifying
    await User.updateOne({ _id: uniUser._id }, { university: 'Harvard University' });
    await plantCode(uniUser._id, '123456');
    const ok = await call('POST', '/api/auth/verify', uniToken, { code: '123456' });
    check(ok.status === 200 && ok.data.verified === true, 'the right code verifies the account');
    const after = await call('GET', '/api/users/me', uniToken);
    check(after.data.verified === true && after.data.university === 'University of Central Missouri', 'the university is set from the email, replacing what they typed');
    const stored = await User.findById(uniUser._id).select('+verifyCode universityDomain').lean();
    check(stored.universityDomain === 'ucmo.edu' && !stored.verifyCode, 'domain saved and the used code removed');
    check((await call('POST', '/api/auth/verify', uniToken, { code: '123456' })).status === 409, 'verifying again says already verified');

    await finishSetup(uniUser._id);
    const edit = await call('PUT', '/api/users/me', uniToken, { name: 'Verify Tester', bio: 'Testing', city: 'Warrensburg', state: 'Missouri', country: 'United States', university: 'Harvard University' });
    check(edit.status === 200 && edit.data.university === 'University of Central Missouri', "a verified student's university can't be changed on the profile");

    // --- Verified: can post, and posts / profiles carry the badge ---
    const post = await call('POST', '/api/posts', uniToken, { category: 'Entertainment', text: 'Verified students can post' });
    check(post.status === 201 && post.data.author?.verified === true, 'a verified student can post, and the post shows them as verified');
    const t13 = await login('user13@seed.test');
    const profile = await call('GET', `/api/users/${uniUser._id}`, t13);
    check(profile.data.verified === true, "their profile shows them as verified to other people");
    const search = await call('GET', `/api/search?q=${encodeURIComponent('Verified students can post')}&type=posts`, t13);
    check(search.data.posts?.[0]?.author?.verified === true, 'search results show the badge too');
  } finally {
    const ids = (await User.find({ email: { $in: [UNI_EMAIL, OTHER_EMAIL] } }).select('_id').lean()).map((u) => u._id);
    await Post.deleteMany({ author: { $in: ids } });
    await User.deleteMany({ _id: { $in: ids } });
    await mongoose.disconnect();
  }

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
