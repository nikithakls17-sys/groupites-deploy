const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { setupStatus } = require('../utils/setup');
const Block = require('../models/Block');
const { hiddenUserIds } = require('../utils/blocks');
const { CATEGORIES } = require('../models/Post');
const THEMES = require('../../shared/themes.json').themes.map((t) => t.id);
const { validate, rules } = require('../middleware/validate');
const { universityForEmail } = require('../utils/universities');
const { isAdmin } = require('../utils/admin');

const router = express.Router();
const { validateFigure, describeFigure } = require('../utils/figure');
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /api/users/search?interest=react,piano&location=missouri
router.get('/search', auth, async (req, res) => {
  try {
    const { interest = '', location = '' } = req.query;
    const conditions = [];

    if (mongoose.isValidObjectId(req.user.id)) {
      // hide yourself and anyone blocked either way
      conditions.push({ _id: { $nin: [req.user.id, ...(await hiddenUserIds(req.user.id))] } });
    }

    // Interest/skill terms: match ANY, in skills or interests
    const terms = interest.split(',').map((t) => t.trim()).filter(Boolean);
    if (terms.length) {
      const regexes = terms.map((t) => new RegExp(escapeRegex(t), 'i'));
      conditions.push({ $or: [{ skills: { $in: regexes } }, { interests: { $in: regexes } }] });
    }

    // Location: match city, state, or country
    // Location: "Warrensburg, Missouri" -> every part must match city, state or country
if (location.trim()) {
  location
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .forEach((part) => {
      const rx = new RegExp(escapeRegex(part), 'i');
      conditions.push({ $or: [{ city: rx }, { state: rx }, { country: rx }] });
    });
}

    const users = await User.find(conditions.length ? { $and: conditions } : {})
      .select('name bio skills interests city state country') // never email/password
      .limit(50)
      .lean();

    res.json(users.map((u) => ({ id: u._id, ...u, _id: undefined })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Search failed' });
  }
});

const PROFILE_FIELDS = 'name email bio city state country university lat lng avatar figure categories theme themeMode interests verified role tourDoneAt emailBeforeVerify';
const PUBLIC_FIELDS = 'name bio city state country university avatar figure interests verified demo'; // what other users can see
const AVATAR_DATA_URL = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_AVATAR_CHARS = 400 * 1024; // the browser resizes to 256px, so this is plenty

// What the frontend needs about student verification: verified, canVerify (their email is from
// a known university and they haven't verified yet) and that university's name
function verificationOf(user) {
  const uni = universityForEmail(user.email);
  return {
    verified: Boolean(user.verified),
    canVerify: Boolean(uni) && !user.verified, // their sign-up email is a university email
    canVerifyOther: !user.verified, // they can verify a different university email in Settings
    university: uni?.name || user.university || '',
  };
}
const toMe = (user) => ({
  id: user._id,
  ...user,
  _id: undefined,
  verified: Boolean(user.verified),
  isAdmin: isAdmin(user), // shows the Admin page link
  role: undefined,
  emailBeforeVerify: undefined, // only used for the admin check
  verification: verificationOf(user),
  setup: setupStatus(user), // which onboarding steps are done (see utils/setup.js)
});

// PUT /api/users/me/tour { done: true } -> { tourDoneAt }  the first-time tour was finished or
// skipped, so it isn't shown again ({ done: false } shows it again after the next login)
router.put('/me/tour', auth, async (req, res) => {
  try {
    const tourDoneAt = req.body?.done === false ? null : new Date();
    await User.updateOne({ _id: req.user.id }, { tourDoneAt });
    res.json({ tourDoneAt });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save that' });
  }
});

// GET /api/users/me -> the logged-in user's profile
router.get('/me', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select(PROFILE_FIELDS).lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json(toMe(user));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load profile' });
  }
});

// Accept a coordinate only if it's a real number in range, else store null
const toCoord = (value, max) => {
  const n = Number(value);
  return value !== null && value !== '' && Number.isFinite(n) && Math.abs(n) <= max ? n : null;
};

// PUT /api/users/me  { name, bio, city, state, country, university, lat, lng, avatar }
// Interests are saved separately with PUT /api/users/me/categories
router.put('/me', auth, validate(rules.profile), async (req, res) => {
  try {
    const { name = '', bio = '', city = '', state = '', country = '', avatar = '' } = req.body;
    const university = String(req.body.university ?? '').trim().replace(/\s+/g, ' ');
    let lat = toCoord(req.body.lat, 90);
    let lng = toCoord(req.body.lng, 180);
    if (lat === null || lng === null) lat = lng = null; // half a coordinate is useless

    if (String(name).trim().length < 3) {
      return res.status(400).json({ message: 'Name must be at least 3 characters' });
    }
    if (university.length > 120) {
      return res.status(400).json({ message: 'University can be at most 120 characters' });
    }
    if (avatar && (typeof avatar !== 'string' || avatar.length > MAX_AVATAR_CHARS || !AVATAR_DATA_URL.test(avatar))) {
      return res.status(400).json({ message: 'Profile picture must be a PNG, JPEG or WebP image' });
    }

    // A verified student's university comes from their email and can't be changed here
    const current = await User.findById(req.user.id).select('verified').lean();
    if (!current) return res.status(404).json({ message: 'User not found' });

    // Only these fields are editable here; email/password are never touched
    const user = await User.findByIdAndUpdate(
      req.user.id,
      {
        name: String(name).trim(),
        bio: String(bio).trim(),
        city: String(city).trim(),
        state: String(state).trim(),
        country: String(country).trim(),
        ...(current.verified ? {} : { university }),
        lat,
        lng,
        avatar,
      },
      { returnDocument: 'after', runValidators: true }
    )
      .select(PROFILE_FIELDS)
      .lean();

    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json(toMe(user));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save profile' });
  }
});

// PUT /api/users/me/location  { country, state, city, lat?, lng? } -> set my location by hand
// (Settings). Only the place changes; lat/lng come from the picked city and power the
// "within N miles" filters, so a city without coordinates clears them.
router.put('/me/location', auth, validate(rules.location), async (req, res) => {
  try {
    let lat = toCoord(req.body.lat, 90);
    let lng = toCoord(req.body.lng, 180);
    if (lat === null || lng === null) lat = lng = null;
    const user = await User.findByIdAndUpdate(
      req.user.id,
      { country: req.body.country.trim(), state: String(req.body.state ?? '').trim(), city: req.body.city.trim(), lat, lng },
      { returnDocument: 'after', runValidators: true }
    )
      .select('city state country lat lng')
      .lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ city: user.city, state: user.state, country: user.country, hasCoordinates: lat !== null, message: 'Your location was saved.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save your location' });
  }
});

// PUT /api/users/me/categories  { categories: ["Tech", ...] } -> the saved list
router.put('/me/categories', auth, validate(rules.categories), async (req, res) => {
  try {
    const picked = Array.isArray(req.body.categories) ? req.body.categories : [];
    if (picked.some((c) => !CATEGORIES.includes(c))) {
      return res.status(400).json({ message: 'Unknown category' });
    }
    const categories = CATEGORIES.filter((c) => picked.includes(c)); // dedupe, keep list order

    const user = await User.findByIdAndUpdate(req.user.id, { categories }, { returnDocument: 'after' })
      .select('categories')
      .lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ categories: user.categories });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save interests' });
  }
});

// PUT /api/users/me/theme  { theme?: "latte", mode?: "light" | "dark" | "system" } -> both saved values
// "espresso" was the old dark theme: it's now Warm Latte in dark mode.
const MODES = ['light', 'dark', 'system'];
router.put('/me/theme', auth, validate(rules.theme), async (req, res) => {
  try {
    let { theme, mode } = req.body;
    if (theme === 'espresso') {
      theme = 'latte';
      mode = mode ?? 'dark';
    }
    if (theme === undefined && mode === undefined) return res.status(400).json({ message: 'Pick a theme or a mode' });
    if (theme !== undefined && !THEMES.includes(theme)) {
      return res.status(400).json({ message: 'Unknown theme' });
    }
    if (mode !== undefined && !MODES.includes(mode)) return res.status(400).json({ message: 'Pick light, dark or system' });
    const changes = { ...(theme !== undefined && { theme }), ...(mode !== undefined && { themeMode: mode }) };
    const user = await User.findByIdAndUpdate(req.user.id, changes, { returnDocument: 'after' })
      .select('theme themeMode')
      .lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ theme: user.theme, mode: user.themeMode });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save theme' });
  }
});

// PUT /api/users/me/figure  { color, body, eyes, arms, hat } -> the saved figure
// Only the options in shared/figure.json are accepted.
router.put('/me/figure', auth, async (req, res) => {
  try {
    const { figure, error } = validateFigure(req.body);
    if (error) return res.status(400).json({ message: error });
    const user = await User.findByIdAndUpdate(req.user.id, { figure }, { returnDocument: 'after' }).select('figure').lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ figure: user.figure });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save your character' });
  }
});

// POST /api/users/me/figure/describe  { text } -> { figure, source: 'ai' | 'random' }
// The AI picks from the allowed options only; if it fails, a random one ("Surprise me").
// Nothing is saved: the builder shows it and the user presses Save.
router.post('/me/figure/describe', auth, validate(rules.describeFigure), async (req, res) => {
  try {
    const { figure, source } = await describeFigure(req.body.text);
    res.json({ figure, source });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not read that description' });
  }
});

// GET /api/users/universities -> universities people have entered, most members first,
// so the Profile box can suggest the same spelling
router.get('/universities', auth, async (req, res) => {
  try {
    const rows = await User.aggregate([
      { $match: { university: { $nin: ['', null] } } },
      { $group: { _id: { $toLower: '$university' }, name: { $first: '$university' }, members: { $sum: 1 } } },
      { $sort: { members: -1, name: 1 } },
      { $limit: 200 },
    ]);
    res.json(rows.map((r) => r.name));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load universities' });
  }
});

// GET /api/users/:id -> another user's public profile (no email/password)
router.get('/:id', auth, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'User not found' });
    }
    // Someone who blocked me looks like they don't exist
    if (await Block.exists({ blocker: req.params.id, blocked: req.user.id })) {
      return res.status(404).json({ message: 'User not found' });
    }
    const user = await User.findById(req.params.id).select(PUBLIC_FIELDS).lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    // So the profile can offer Unblock instead of Block
    const blockedByMe = Boolean(await Block.exists({ blocker: req.user.id, blocked: req.params.id }));
    res.json({ id: user._id, ...user, _id: undefined, blockedByMe });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load profile' });
  }
});

module.exports = router;