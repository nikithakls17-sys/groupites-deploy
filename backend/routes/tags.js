const express = require('express');
const Tag = require('../models/Tag');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { sortInterests } = require('../utils/sortInterests');
const { groups } = require('../../shared/categories.json');

// Skills & interests. The Tag collection is the shared list everyone picks from;
// a user's own picks are stored as labels in User.interests.
const router = express.Router();

const CARD_NAMES = groups.flatMap((g) => g.categories.map((c) => c.name));
const MAX_TAG_LENGTH = 40;
const MAX_TAGS = 50;

const toTag = (t) => ({ label: t.label, categories: t.categories });

// The shared tag a typed text means, or null if nobody has added it yet
const findTag = (text) => Tag.findOne({ name: Tag.normalise(text) }).lean();

// Sorts a brand-new tag into cards and adds it to the shared list
async function createTag(text) {
  const label = String(text).trim().replace(/\s+/g, ' ');
  const { categories, source } = await sortInterests(label);
  const name = Tag.normalise(label);
  // Upsert so two people adding the same new tag at once end up with one entry
  return Tag.findOneAndUpdate(
    { name },
    { $setOnInsert: { name, label, categories, source } },
    { upsert: true, returnDocument: 'after' }
  ).lean();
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
    const tags = await Promise.all(user.interests.map(async (i) => (await findTag(i)) || createTag(i)));
    res.json(tags.map(toTag));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load your skills & interests' });
  }
});

// POST /api/tags/mine  { text: "React" } -> { tag: { label, categories }, isNew }
// Picking a tag from the shared list just adds it to the user; typing a new one
// sorts it into cards first and adds it to the shared list for everyone.
router.post('/mine', auth, async (req, res) => {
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

    const existing = await findTag(text);
    const tag = existing || (await createTag(text));
    const name = Tag.normalise(tag.label);
    if (user.interests.some((i) => Tag.normalise(i) === name)) {
      return res.status(409).json({ message: `You already have ${tag.label}` });
    }

    await User.updateOne({ _id: req.user.id }, { $push: { interests: tag.label } });
    res.status(201).json({ tag: toTag(tag), isNew: !existing });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not add that skill or interest' });
  }
});

// DELETE /api/tags/mine/:label -> removes it from the user (it stays on the shared list)
router.delete('/mine/:label', auth, async (req, res) => {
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
