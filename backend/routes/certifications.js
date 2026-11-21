const express = require('express');
const mongoose = require('mongoose');
const Certification = require('../models/Certification');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { validate, rules } = require('../middleware/validate');

// Optional certifications on a profile. Any logged-in user can read them;
// only the owner can add, edit or delete.
const router = express.Router();

const MAX_PER_USER = 20;
const MAX_TEXT = 120;
const MAX_LINK = 500;

const clean = (value) => (typeof value === 'string' ? value.trim() : '');

const toCertification = (c) => ({
  id: c._id,
  name: c.name,
  issuer: c.issuer,
  date: c.date,
  link: c.link,
  skill: c.skill || '', // older certifications may not be linked yet
});

// True for a real calendar date written as YYYY-MM-DD
function isRealDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// Web links only, so a saved link can't run a script when someone clicks it.
// "coursera.org/verify/abc" becomes https://... Returns null if it isn't a web link.
function toWebLink(value) {
  const link = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const { protocol } = new URL(link);
    return protocol === 'http:' || protocol === 'https:' ? link : null;
  } catch {
    return null;
  }
}

// The user's own tag matching `value` (any capitalisation), written the way they saved it
const matchSkill = (value, skills) => skills.find((s) => s.toLowerCase() === value.toLowerCase()) || null;

// Checks the form fields against the user's skills & interests. Returns { fields } or { error }.
function readFields(body, skills) {
  const name = clean(body.name);
  const issuer = clean(body.issuer);
  const date = clean(body.date);
  const rawLink = clean(body.link);

  if (!name) return { error: 'Add the certification name' };
  if (!issuer) return { error: 'Add who issued it' };
  if (name.length > MAX_TEXT || issuer.length > MAX_TEXT) {
    return { error: `Name and issuer can be at most ${MAX_TEXT} characters` };
  }
  if (date && !isRealDate(date)) return { error: 'Enter a valid date' };

  if (skills.length === 0) return { error: 'Add a skill on your Skills & Interests page first' };
  const skill = matchSkill(clean(body.skill), skills);
  if (!skill) return { error: 'Pick which of your skills this certification is for' };

  const link = rawLink ? toWebLink(rawLink) : '';
  if (link === null) return { error: 'The link must be a web address starting with http:// or https://' };
  if (link.length > MAX_LINK) return { error: `Links can be at most ${MAX_LINK} characters` };

  return { fields: { name, issuer, date, link, skill } };
}

// Loads the certification and checks the logged-in user owns it.
// Sends the error response itself and returns null when they can't change it.
async function loadOwnCertification(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(404).json({ message: 'Certification not found' });
    return null;
  }
  const certification = await Certification.findById(req.params.id);
  if (!certification) {
    res.status(404).json({ message: 'Certification not found' });
    return null;
  }
  if (String(certification.user) !== String(req.user.id)) {
    res.status(403).json({ message: 'You can only change your own certifications' });
    return null;
  }
  return certification;
}

// GET /api/certifications/user/:userId -> newest first, undated last
router.get('/user/:userId', auth, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.userId)) {
      return res.status(404).json({ message: 'User not found' });
    }
    const certifications = await Certification.find({ user: req.params.userId })
      .sort({ date: -1, createdAt: -1 })
      .lean();
    res.json(certifications.map(toCertification));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load certifications' });
  }
});

// The logged-in user's skills & interests, which certifications link to
const mySkills = async (userId) => (await User.findById(userId).select('interests').lean())?.interests || [];

// POST /api/certifications  { name, issuer, skill, date?, link? }
router.post('/', auth, validate(rules.certification), async (req, res) => {
  try {
    const { fields, error } = readFields(req.body, await mySkills(req.user.id));
    if (error) return res.status(400).json({ message: error });

    const count = await Certification.countDocuments({ user: req.user.id });
    if (count >= MAX_PER_USER) {
      return res.status(400).json({ message: `You can add up to ${MAX_PER_USER} certifications` });
    }

    const certification = await Certification.create({ user: req.user.id, ...fields });
    res.status(201).json(toCertification(certification));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not add certification' });
  }
});

// PUT /api/certifications/:id  { name, issuer, skill, date?, link? } -> replaces all the fields
router.put('/:id', auth, validate(rules.editCertification), async (req, res) => {
  try {
    const certification = await loadOwnCertification(req, res);
    if (!certification) return;

    const { fields, error } = readFields(req.body, await mySkills(req.user.id));
    if (error) return res.status(400).json({ message: error });

    certification.set(fields);
    await certification.save();
    res.json(toCertification(certification));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not update certification' });
  }
});

// DELETE /api/certifications/:id
router.delete('/:id', auth, validate(rules.certificationId), async (req, res) => {
  try {
    const certification = await loadOwnCertification(req, res);
    if (!certification) return;

    await certification.deleteOne();
    res.json({ message: 'Certification deleted', id: certification._id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not delete certification' });
  }
});

module.exports = router;
