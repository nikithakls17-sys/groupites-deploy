const User = require('../models/User');

// New members go through setup in order: 1) fill in their profile, 2) add skills & interests.
// Cards, feeds, posting, Find and Messages open once both are done.
const SETUP_FIELDS = 'name bio city state country interests';

const filled = (v) => typeof v === 'string' && v.trim().length > 0;

// Same required fields as the Profile form: name (3+ letters), country, state, city, bio
const profileDone = (u) =>
  filled(u.name) && u.name.trim().length >= 3 && filled(u.country) && filled(u.state) && filled(u.city) && filled(u.bio);

// { profile, interests, done, next: 'profile' | 'interests' | null }
function setupStatus(user) {
  const profile = profileDone(user);
  const interests = (user.interests || []).length > 0;
  return { profile, interests, done: profile && interests, next: !profile ? 'profile' : !interests ? 'interests' : null };
}

// Route guard: only members who finished setup get through
async function requireSetup(req, res, next) {
  try {
    const user = await User.findById(req.user.id).select(SETUP_FIELDS).lean();
    if (!user) return res.status(401).json({ message: 'User not found' });
    const status = setupStatus(user);
    if (status.done) return next();
    return res.status(403).json({
      code: 'SETUP_INCOMPLETE',
      next: status.next,
      message:
        status.next === 'profile'
          ? 'Finish setting up your profile first.'
          : 'Add at least one skill or interest first.',
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not check your profile' });
  }
}

module.exports = { setupStatus, requireSetup, SETUP_FIELDS };
