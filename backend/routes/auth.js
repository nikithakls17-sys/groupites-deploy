const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const loginLimiter = require('../utils/loginLimiter');
const { validate, rules } = require('../middleware/validate');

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

    // Signup logs the user straight in, so it returns a token just like /login
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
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

module.exports = router;
