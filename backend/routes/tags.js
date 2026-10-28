const express = require('express');
const Tag = require('../models/Tag');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { sortInterests } = require('../utils/sortInterests');

// Interest tags on the logged-in user's profile (stored in User.interests).
// Each tag is sorted into card categories by the AI, once per distinct tag.
const router = express.Router();

const MAX_TAG_LENGTH = 40;
const MAX_TAGS = 50;

// Finds a tag's cards, asking the AI only the first time anyone uses that tag
async function findOrSortTag(text) {
  const name = Tag.normalise(text);
  const known = await Tag.findOne({ name }).lean();
  if (known) return known;

  const { categories, source } = await sortInterests(text);
  // Upsert so two people adding the same new tag at once end up with one entry
  return Tag.findOneAndUpdate(
    { name },
    { $setOnInsert: { name, label: String(text).trim().replace(/\s+/g, ' '), categories, source } },
    { upsert: true, returnDocument: 'after' }
  ).lean();
}

const toTag = (t) => ({ label: t.label, categories: t.categories });

// GET /api/tags/mine -> [{ label, categories }] in the order they were added
router.get('/mine', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('interests').lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    // Older profiles may hold interests that were never sorted; sort them now
    const tags = await Promise.all(user.interests.map(findOrSortTag));
    res.json(tags.map(toTag));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load your interests' });
  }
});

// POST /api/tags/mine  { text: "ceramics" }
// -> { tag: { label, categories }, categories: [the user's saved cards] }
// The tag's cards are added to the user's cards too, so its posts show up on Cards.
router.post('/mine', auth, async (req, res) => {
  try {
    const text = String(req.body.text || '').trim();
    if (!text) {
      return res.status(400).json({ message: 'Type an interest to add' });
    }
    if (text.length > MAX_TAG_LENGTH) {
      return res.status(400).json({ message: `Keep it under ${MAX_TAG_LENGTH} characters` });
    }

    const user = await User.findById(req.user.id).select('interests').lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    const name = Tag.normalise(text);
    if (user.interests.some((i) => Tag.normalise(i) === name)) {
      return res.status(409).json({ message: 'You already have that interest' });
    }
    if (user.interests.length >= MAX_TAGS) {
      return res.status(400).json({ message: `You can add up to ${MAX_TAGS} interests` });
    }

    const tag = await findOrSortTag(text);
    const updated = await User.findByIdAndUpdate(
      req.user.id,
      { $push: { interests: tag.label }, $addToSet: { categories: { $each: tag.categories } } },
      { returnDocument: 'after' }
    )
      .select('categories')
      .lean();

    res.status(201).json({ tag: toTag(tag), categories: updated.categories });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not add that interest' });
  }
});

// DELETE /api/tags/mine/:label -> removes the tag (the cards stay picked)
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
    res.status(500).json({ message: 'Could not remove that interest' });
  }
});

module.exports = router;
