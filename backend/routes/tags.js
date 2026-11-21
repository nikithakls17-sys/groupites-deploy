const express = require('express');
const Tag = require('../models/Tag');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { checkTag } = require('../utils/sortInterests');
const { groups } = require('../../shared/categories.json');
const { validate, rules } = require('../middleware/validate');

// Skills & interests. The Tag collection is the shared list everyone picks from;
// a user's own picks are stored as labels in User.interests.
const router = express.Router();

const CARD_NAMES = groups.flatMap((g) => g.categories.map((c) => c.name));
const MAX_TAG_LENGTH = 40;
const MAX_TAGS = 50;

const toTag = (t) => ({ label: t.label, categories: t.categories });
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Labels of shared tags that look close to the text, so the AI can merge into one of them
async function similarLabels(text) {
  const name = Tag.normalise(text);
  const stem = escapeRegex(name.replace(/[^a-z0-9]/g, '').slice(0, 3));
  const query = stem.length >= 2 ? { name: { $regex: `^${stem}` } } : { name };
  const tags = await Tag.find(query).select('label').limit(20).lean();
  return tags.map((t) => t.label);
}

// Finds the shared tag for a typed text, or creates it after the AI check.
// -> { tag, isNew } or { invalid: true }. With validate=false (older saved interests) it never rejects.
async function resolveTag(text, { validate = true } = {}) {
  const known = await Tag.lookup(text);
  if (known) return { tag: known, isNew: false };

  const typed = Tag.normalise(text);
  const check = await checkTag(String(text).trim(), await similarLabels(text));
  if (validate && !check.valid) return { invalid: true };

  // The AI may have mapped it onto a tag we already have: remember this spelling there
  const existing = await Tag.lookup(check.canonical);
  if (existing) {
    const tag = await Tag.findByIdAndUpdate(
      existing._id,
      existing.name === typed ? {} : { $addToSet: { aliases: typed } },
      { returnDocument: 'after' }
    ).lean();
    return { tag, isNew: false };
  }

  const name = Tag.normalise(check.canonical);
  // Upsert so two people adding the same new tag at once end up with one entry
  const tag = await Tag.findOneAndUpdate(
    { name },
    {
      $setOnInsert: { name, label: check.canonical, categories: check.cards, source: check.source, aiPending: Boolean(check.aiPending) },
      ...(name === typed ? {} : { $addToSet: { aliases: typed } }),
    },
    { upsert: true, returnDocument: 'after' }
  ).lean();
  return { tag, isNew: true };
}

// GET /api/tags -> the whole shared list, grouped by card in card order:
// [{ card: "Tech", tags: [{ label, categories }] }, ..., { card: null, tags: [...] }]
// A tag under several cards appears in each. card: null holds tags no card fits.
router.get('/', auth, async (req, res) => {
  try {
    const tags = await Tag.find().sort({ label: 1 }).collation({ locale: 'en' }).lean();
    const grouped = CARD_NAMES.map((card) => ({
      card,
      tags: tags.filter((t) => t.categories.includes(card)).map(toTag),
    }));
    grouped.push({ card: null, tags: tags.filter((t) => t.categories.length === 0).map(toTag) });
    res.json(grouped.filter((g) => g.tags.length > 0));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load skills & interests' });
  }
});

// GET /api/tags/mine -> [{ label, categories }] in the order they were added
router.get('/mine', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('interests').lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    // Older profiles may hold interests that are not on the shared list yet; add them now
    const tags = await Promise.all(
      user.interests.map(async (i) => (await resolveTag(i, { validate: false })).tag)
    );
    res.json(tags.map(toTag));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load your skills & interests' });
  }
});

// GET /api/tags/my-cards -> { cards: ["Tech", ...] }
// My Cards: every card the user's skills & interests fall under, in card order
router.get('/my-cards', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('interests').lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    const tags = await Promise.all(
      user.interests.map(async (i) => (await resolveTag(i, { validate: false })).tag)
    );
    const covered = new Set(tags.flatMap((t) => t.categories));
    res.json({ cards: CARD_NAMES.filter((c) => covered.has(c)) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load your cards' });
  }
});

// POST /api/tags/mine  { text: "reactjs" } -> { tag: { label, categories }, isNew, merged }
// Picking a tag from the shared list just adds it to the user. A typed one the list doesn't
// know is checked by the AI: rejected if it isn't real, merged into an existing tag if it's
// another spelling, otherwise added to the shared list for everyone.
// merged: true when the saved name differs from what was typed ("Added as React").
router.post('/mine', auth, validate(rules.addTag), async (req, res) => {
  try {
    const text = String(req.body.text || '').trim();
    if (!text) {
      return res.status(400).json({ message: 'Type a skill or interest to add' });
    }
    if (text.length > MAX_TAG_LENGTH) {
      return res.status(400).json({ message: `Keep it under ${MAX_TAG_LENGTH} characters` });
    }

    const user = await User.findById(req.user.id).select('interests').lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.interests.length >= MAX_TAGS) {
      return res.status(400).json({ message: `You can add up to ${MAX_TAGS} skills & interests` });
    }

    const result = await resolveTag(text);
    if (result.invalid) {
      return res.status(422).json({ message: "That doesn't look like a real skill or interest" });
    }
    const { tag, isNew } = result;
    const name = Tag.normalise(tag.label);
    if (user.interests.some((i) => Tag.normalise(i) === name)) {
      return res.status(409).json({ message: `You already have ${tag.label}` });
    }

    await User.updateOne({ _id: req.user.id }, { $push: { interests: tag.label } });
    res.status(201).json({ tag: toTag(tag), isNew, merged: tag.label !== text });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not add that skill or interest' });
  }
});

// DELETE /api/tags/mine/:label -> removes it from the user (it stays on the shared list)
router.delete('/mine/:label', auth, validate(rules.removeTag), async (req, res) => {
  try {
    const name = Tag.normalise(req.params.label);
    const user = await User.findById(req.user.id).select('interests');
    if (!user) return res.status(404).json({ message: 'User not found' });
    user.interests = user.interests.filter((i) => Tag.normalise(i) !== name);
    await user.save();
    res.json({ removed: req.params.label });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not remove that skill or interest' });
  }
});

module.exports = router;
