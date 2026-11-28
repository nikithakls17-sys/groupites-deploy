const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const loginLimiter = require('../utils/loginLimiter');
const { validate, rules } = require('../middleware/validate');
const auth = require('../middleware/auth');
const { universityForEmail, suggestUniversityEmails } = require('../utils/universities');
const { sendCode, checkCode, removeVerification } = require('../utils/verification');

const router = express.Router();
const SALT_ROUNDS = 10; // matches scripts/seed.js
const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

// Payload shape must match middleware/auth.js, which reads decoded.id
const signToken = (user) =>
  jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
const publicUser = (user) => ({ id: user._id, name: user.name, email: user.email });

// POST /api/auth/signup  { email, password, name? }
router.post('/signup', validate(rules.signup), async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const { password, name = '' } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }
    if (password.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters' });
    }

    if (await User.exists({ email })) {
      return res.status(409).json({ message: 'An account with that email already exists' });
    }

    const hashed = await bcrypt.hash(password, SALT_ROUNDS);
    const user = await User.create({ name: String(name).trim(), email, password: hashed });

    // A university email gets a 6-digit code to confirm it; anyone else can browse right away
    // (but only verified students can post). The account exists even if the email fails.
    const uni = universityForEmail(email);
    let verification = { needed: false };
    if (uni) {
      const sent = await sendCode(user);
      verification = { needed: true, university: uni.name, sent: !sent.error, ...(sent.error && { message: sent.error.message }) };
    }

    // Signup logs the user straight in, so it returns a token just like /login
    res.status(201).json({ token: signToken(user), user: publicUser(user), verification });
  } catch (err) {
    // Two signups racing past the exists() check above hit the unique index instead
    if (err.code === 11000) {
      return res.status(409).json({ message: 'An account with that email already exists' });
    }
    console.error(err);
    res.status(500).json({ message: 'Signup failed' });
  }
});

// POST /api/auth/login  { email, password }
router.post('/login', validate(rules.login), async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const { password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    // Too many wrong passwords for this email or from this IP: make them wait
    const waitMs = loginLimiter.retryAfter(email, req.ip);
    if (waitMs > 0) {
      const minutes = Math.ceil(waitMs / 60000);
      res.set('Retry-After', String(Math.ceil(waitMs / 1000)));
      return res.status(429).json({
        message: `Too many failed logins. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      });
    }

    const user = await User.findOne({ email });
    const ok = user && (await bcrypt.compare(password, user.password));
    if (!ok) {
      loginLimiter.recordFailure(email, req.ip);
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    loginLimiter.recordSuccess(email);
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Login failed' });
  }
});

// PUT /api/auth/password  { currentPassword, newPassword } -> changes my password (Settings)
// A wrong current password answers 400, not 401 (401 would log them out), and counts toward the
// same lockout as wrong logins so it can't be used to guess passwords.
router.put('/password', auth, validate(rules.changePassword), async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user.id).select('email password');
    if (!user) return res.status(401).json({ message: 'User not found' });

    const waitMs = loginLimiter.retryAfter(user.email, req.ip);
    if (waitMs > 0) {
      const minutes = Math.ceil(waitMs / 60000);
      return res.status(429).json({ message: `Too many wrong passwords. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` });
    }
    if (!(await bcrypt.compare(currentPassword, user.password))) {
      loginLimiter.recordFailure(user.email, req.ip);
      return res.status(400).json({ code: 'WRONG_PASSWORD', message: 'Your current password is not right.' });
    }
    if (await bcrypt.compare(newPassword, user.password)) {
      return res.status(400).json({ message: 'Choose a new password that is different from your current one.' });
    }

    user.password = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await user.save();
    loginLimiter.recordSuccess(user.email);
    res.json({ message: 'Your password was changed.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not change your password' });
  }
});

// POST /api/auth/verify/send -> emails a new 6-digit code to my university email
router.post('/verify/send', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('+verifyCode email verified');
    if (!user) return res.status(401).json({ message: 'User not found' });
    const result = await sendCode(user);
    if (result.error) return res.status(result.status).json(result.error);
    res.json({ message: `We sent a code to ${user.email}.`, university: result.university });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not send a code' });
  }
});

// POST /api/auth/verify/email  { email: "me@ucmo.edu" } -> emails a code to a DIFFERENT university
// email (for people who signed up with gmail or made a typo). Their login email stays the same until
// they enter the code with POST /api/auth/verify; then it becomes this one.
router.post('/verify/email', auth, validate(rules.otherEmail), async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('+verifyCode email verified');
    if (!user) return res.status(401).json({ message: 'User not found' });
    const result = await sendCode(user, { otherEmail: req.body.email });
    if (result.error) return res.status(result.status).json(result.error);
    res.json({ message: `We sent a code to ${result.email}.`, email: result.email, university: result.university });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not send a code' });
  }
});

// GET /api/auth/email-suggestions?email=a@umco.edu -> { suggestions: ["a@ucmo.edu", ...] }
// Sign-up's "Did you mean ...?" for university domains with a typo. Public; reveals nothing about accounts.
router.get('/email-suggestions', (req, res) => {
  const email = typeof req.query.email === 'string' ? req.query.email.slice(0, 254) : '';
  res.json({ suggestions: suggestUniversityEmails(email) });
});

// POST /api/auth/verify  { code: "123456" } -> { verified: true, university }
// DELETE /api/auth/verify -> { email, freed }  Settings > University email > Remove university email
// The account is no longer verified (no badge, no new posts until verified again); posts stay.
router.delete('/verify', auth, async (req, res) => {
  try {
    const result = await removeVerification(req.user.id);
    if (result.error) return res.status(result.status).json(result.error);
    res.json({ email: result.email, freed: result.freed, message: result.freed ? `Removed. Your login email is ${result.email} again, and ${result.verifiedEmail} can be verified again.` : 'Removed. You can verify again any time.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not remove your university email' });
  }
});

router.post('/verify', auth, validate(rules.verifyCode), async (req, res) => {
  try {
    const result = await checkCode(req.user.id, req.body.code);
    if (result.error) return res.status(result.status).json(result.error);
    res.json({ verified: true, university: result.university, email: result.email, message: `You're verified as a student at ${result.university}.` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not check the code' });
  }
});

module.exports = router;
