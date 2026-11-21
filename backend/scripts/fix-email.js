// Changes an account's email from an old address to a new one, e.g. a typo made at sign-up:
//   node scripts/fix-email.js old@umco.edu new@ucmo.edu
// Keeps everything else (posts, chats, likes, password); only the email changes. The account is
// marked NOT verified, so the person confirms the new address with a code (Settings > Student
// verification). Works on the database in MONGO_URI.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const User = require('../models/User');

const clean = (email) => String(email || '').trim().toLowerCase();
const looksLikeEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

// -> { ok: true, user } or { ok: false, message }
async function fixEmail(oldEmail, newEmail) {
  const from = clean(oldEmail);
  const to = clean(newEmail);
  if (!looksLikeEmail(from) || !looksLikeEmail(to)) return { ok: false, message: 'Give two email addresses: old then new.' };
  if (from === to) return { ok: false, message: 'The old and new email are the same.' };
  if (!(await User.exists({ email: from }))) return { ok: false, message: `No account with the email ${from}.` };
  if (await User.exists({ email: to })) return { ok: false, message: `Another account already uses ${to}. Nothing was changed.` };

  const user = await User.findOneAndUpdate(
    { email: from },
    { email: to, verified: false, verifiedAt: null, universityDomain: '', $unset: { verifyCode: 1 } },
    { returnDocument: 'after' }
  )
    .select('name email verified university')
    .lean();
  return { ok: true, user };
}

if (require.main === module) {
  (async () => {
    const [oldEmail, newEmail] = process.argv.slice(2);
    await mongoose.connect(process.env.MONGO_URI);
    const result = await fixEmail(oldEmail, newEmail);
    await mongoose.disconnect();
    if (!result.ok) {
      console.error(result.message);
      process.exit(1);
    }
    const u = result.user;
    console.log('Email changed:');
    console.log(`  name:       ${u.name || '(no name)'}`);
    console.log(`  email:      ${clean(oldEmail)} -> ${u.email}`);
    console.log(`  verified:   ${u.verified} (confirm it in Settings > Student verification)`);
    console.log(`  university: ${u.university || '(none)'}`);
    console.log('Posts, chats, likes and the password are unchanged.');
  })().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { fixEmail };
