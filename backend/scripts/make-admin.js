// Makes an account an admin (can approve or reject pending posts on the Admin page), or not.
//   node scripts/make-admin.js someone@ucmo.edu
//   node scripts/make-admin.js someone@ucmo.edu --remove
// Works on the database in MONGO_URI (so on Atlas it changes the live site).
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const User = require('../models/User');

(async () => {
  const email = String(process.argv[2] || '').trim().toLowerCase();
  const remove = process.argv.includes('--remove');
  if (!email || email.startsWith('--')) {
    console.error('Usage: node scripts/make-admin.js you@example.edu [--remove]');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI);
  const user = await User.findOneAndUpdate({ email }, { role: remove ? 'member' : 'admin' }, { returnDocument: 'after' }).lean();
  await mongoose.disconnect();
  if (!user) {
    console.error(`No account with the email ${email}. Sign up first, then run this again.`);
    process.exit(1);
  }
  console.log(remove ? `${email} is no longer an admin.` : `${email} is now an admin. Log out and in again to see the Admin page.`);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
