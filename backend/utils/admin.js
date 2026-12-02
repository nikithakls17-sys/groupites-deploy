// Admins (our team's accounts) review posts that content moderation held as "pending".
// Someone is an admin when their account has role "admin" (scripts/make-admin.js) or their email
// is in ADMIN_EMAILS (comma separated, e.g. on Render). Verifying a university email switches the
// login email (the old one is kept in emailBeforeVerify), so either email being listed counts.
const User = require('../models/User');

const adminEmails = () =>
  String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

const isAdmin = (user) => {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const listed = adminEmails();
  return [user.email, user.emailBeforeVerify].some((e) => e && listed.includes(String(e).toLowerCase()));
};

// Route guard: only admins get through
async function requireAdmin(req, res, next) {
  try {
    const user = await User.findById(req.user.id).select('email emailBeforeVerify role').lean();
    if (!user) return res.status(401).json({ message: 'User not found' });
    if (!isAdmin(user)) return res.status(403).json({ message: 'Only admins can do that' });
    req.admin = user;
    return next();
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Could not check your account' });
  }
}

module.exports = { isAdmin, requireAdmin };
