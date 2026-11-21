const express = require('express');
const mongoose = require('mongoose');
const Like = require('../models/Like');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { hiddenUserIds } = require('../utils/blocks');
const { validate, rules } = require('../middleware/validate');

const router = express.Router();

const PUBLIC_FIELDS = 'name bio city state country university avatar interests'; // same as other users' profiles
const MAX_PEOPLE = 50; // avatars are images, so keep the lists small

// items: [{ id, since }] -> the people to show, in the same order (never email/password)
async function peopleFor(items) {
  const users = await User.find({ _id: { $in: items.map((i) => i.id) } })
    .select(PUBLIC_FIELDS)
    .lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  return items
    .filter((i) => byId.has(String(i.id)))
    .map((i) => {
      const u = byId.get(String(i.id));
      return {
        id: u._id,
        name: u.name,
        bio: u.bio,
        city: u.city,
        state: u.state,
        country: u.country,
        university: u.university,
        avatar: u.avatar,
        interests: u.interests,
        since: i.since,
      };
    });
}

// GET /api/likes -> ids of everyone I've liked (so the button shows the right state after a refresh)
router.get('/', auth, async (req, res) => {
  try {
    const likes = await Like.find({ liker: req.user.id }).select('liked').lean();
    res.json(likes.map((l) => String(l.liked)));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load likes' });
  }
});

// GET /api/likes/matches -> people I liked who also liked me (newest match first)
router.get('/matches', auth, async (req, res) => {
  try {
    const me = req.user.id;
    const hidden = new Set((await hiddenUserIds(me)).map(String));
    const mine = await Like.find({ liker: me }).select('liked createdAt').lean();
    const theirs = await Like.find({ liked: me, liker: { $in: mine.map((l) => l.liked) } })
      .select('liker createdAt')
      .lean();

    const myTime = new Map(mine.map((l) => [String(l.liked), l.createdAt]));
    const items = theirs
      .filter((l) => !hidden.has(String(l.liker)))
      .map((l) => {
        // the match happened when the second like was made
        const a = myTime.get(String(l.liker));
        return { id: l.liker, since: a > l.createdAt ? a : l.createdAt };
      })
      .sort((a, b) => b.since - a.since)
      .slice(0, MAX_PEOPLE);

    res.json(await peopleFor(items));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load matches' });
  }
});

// GET /api/likes/received -> people who liked me that I haven't liked back (newest first)
router.get('/received', auth, async (req, res) => {
  try {
    const me = req.user.id;
    const hidden = new Set((await hiddenUserIds(me)).map(String));
    const mine = await Like.find({ liker: me }).select('liked').lean();
    const iLiked = new Set(mine.map((l) => String(l.liked)));

    const likes = await Like.find({ liked: me }).sort({ createdAt: -1 }).select('liker createdAt').lean();
    const items = likes
      .filter((l) => !iLiked.has(String(l.liker)) && !hidden.has(String(l.liker)))
      .slice(0, MAX_PEOPLE)
      .map((l) => ({ id: l.liker, since: l.createdAt }));

    res.json(await peopleFor(items));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load likes' });
  }
});

// POST /api/likes/:userId -> like (safe to call twice, never creates a duplicate)
// Answers { liked: true, matched } where matched means they had already liked me
router.post('/:userId', auth, validate(rules.userId), async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ message: 'Invalid user id' });
    }
    if (String(userId) === String(req.user.id)) {
      return res.status(400).json({ message: 'You cannot like yourself' });
    }
    if (!(await User.exists({ _id: userId }))) {
      return res.status(404).json({ message: 'User not found' });
    }

    const result = await Like.updateOne(
      { liker: req.user.id, liked: userId },
      { $setOnInsert: { liker: req.user.id, liked: userId } },
      { upsert: true }
    );
    const matched = Boolean(await Like.exists({ liker: userId, liked: req.user.id }));
    // A brand-new like pings the other person live (liking twice sends nothing)
    if (result.upsertedCount > 0) {
      req.app.get('io')?.to(`user:${userId}`).emit('notify', { type: matched ? 'match' : 'like' });
    }
    res.json({ liked: true, matched });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not like user' });
  }
});

// POST /api/likes/:userId/unmatch -> remove a match: both likes are deleted, so the person
// leaves Matches for both of us. Only works on a current match.
router.post('/:userId/unmatch', auth, validate(rules.userId), async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ message: 'Invalid user id' });
    }
    const me = req.user.id;

    const iLiked = await Like.exists({ liker: me, liked: userId });
    const theyLiked = await Like.exists({ liker: userId, liked: me });
    if (!iLiked || !theyLiked) {
      return res.status(404).json({ message: 'You are not matched with this person' });
    }

    await Like.deleteMany({
      $or: [
        { liker: me, liked: userId },
        { liker: userId, liked: me },
      ],
    });
    // Their Matches page (if open) refreshes live
    req.app.get('io')?.to(`user:${userId}`).emit('notify', { type: 'unmatch' });
    res.json({ unmatched: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not unmatch' });
  }
});

// DELETE /api/likes/:userId -> unlike
router.delete('/:userId', auth, validate(rules.userId), async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ message: 'Invalid user id' });
    }
    await Like.deleteOne({ liker: req.user.id, liked: userId });
    res.json({ liked: false });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not unlike user' });
  }
});

module.exports = router;

