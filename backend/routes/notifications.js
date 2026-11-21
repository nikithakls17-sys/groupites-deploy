const express = require('express');
const mongoose = require('mongoose');
const Message = require('../models/Message');
const Like = require('../models/Like');
const Seen = require('../models/Seen');
const Post = require('../models/Post');
const Interest = require('../models/Interest');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { hiddenUserIds } = require('../utils/blocks');
const { validate, rules } = require('../middleware/validate');

const router = express.Router();
const LIMIT = 30; // items in the notifications panel
const toId = (id) => new mongoose.Types.ObjectId(id);

// When this person last looked at Matches and at who is interested in their posts.
// First time ever: start counting from now, so old likes and interest don't show up as new.
async function loadSeen(userId) {
  const seen = await Seen.findOneAndUpdate(
    { user: userId },
    { $setOnInsert: { matchesSeenAt: new Date() } },
    { upsert: true, returnDocument: 'after' }
  ).lean();
  const matchesSeenAt = seen.matchesSeenAt || new Date();
  return { matchesSeenAt, interestedSeenAt: seen.interestedSeenAt || matchesSeenAt };
}

// The posts I wrote (id, category, text)
const myPosts = (userId) => Post.find({ author: userId }).select('category text').lean();

// GET /api/notifications -> { messages, matches, interested }  (the side-menu badges)
//   messages:   messages sent to me that I haven't read
//   matches:    likes I received since I last opened the Matches page
//   interested: people who pressed Interested on my posts since I last looked
router.get('/', auth, async (req, res) => {
  try {
    const me = req.user.id;
    const hidden = await hiddenUserIds(me); // people I blocked or who blocked me
    const seen = await loadSeen(me);

    // Only messages that have a readAt field set to null are unread: older messages have no field, so they count as read
    const messages = await Message.countDocuments({
      recipient: me,
      sender: { $nin: hidden },
      readAt: { $exists: true, $eq: null },
    });

    const matches = await Like.countDocuments({
      liked: me,
      liker: { $nin: hidden },
      createdAt: { $gt: seen.matchesSeenAt },
    });

    const posts = await myPosts(me);
    const interested = posts.length
      ? await Interest.countDocuments({
          post: { $in: posts.map((p) => p._id) },
          user: { $nin: hidden },
          createdAt: { $gt: seen.interestedSeenAt },
        })
      : 0;

    res.json({ messages, matches, interested });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load notifications' });
  }
});

// GET /api/notifications/recent -> { items: [...] } newest first, at most LIMIT
// Every item: { id, type, createdAt, unread, userId, name, avatar, ... }
//   type "message":    unread messages from one person   (+ text, count)
//   type "like":       someone liked me
//   type "match":      someone liked me and I liked them back
//   type "interested": someone pressed Interested on my post (+ postId, category, snippet)
// Messages show only while they're unread; the other kinds stay and turn "read".
router.get('/recent', auth, async (req, res) => {
  try {
    const me = req.user.id;
    const hidden = await hiddenUserIds(me);
    const hiddenIds = hidden.map(toId);
    const seen = await loadSeen(me);

    // 1. Unread messages, one item per sender
    const unread = await Message.aggregate([
      {
        $match: {
          recipient: toId(me),
          sender: { $nin: hiddenIds },
          $expr: { $eq: [{ $type: '$readAt' }, 'null'] },
        },
      },
      { $sort: { createdAt: -1 } },
      { $group: { _id: '$sender', count: { $sum: 1 }, text: { $first: '$text' }, createdAt: { $first: '$createdAt' } } },
      { $sort: { createdAt: -1 } },
      { $limit: LIMIT },
    ]);

    // 2. Likes I received, and which of those people I liked back (= a match)
    const likes = await Like.find({ liked: me, liker: { $nin: hidden } })
      .sort({ createdAt: -1 })
      .limit(LIMIT)
      .lean();
    const likedBack = new Set(
      (await Like.find({ liker: me, liked: { $in: likes.map((l) => l.liker) } }).select('liked').lean()).map((l) =>
        String(l.liked)
      )
    );

    // 3. People interested in my posts
    const posts = await myPosts(me);
    const postById = Object.fromEntries(posts.map((p) => [String(p._id), p]));
    const interests = posts.length
      ? await Interest.find({ post: { $in: posts.map((p) => p._id) }, user: { $nin: hidden } })
          .sort({ createdAt: -1 })
          .limit(LIMIT)
          .lean()
      : [];

    // The people involved (name and picture only, never email or password)
    const userIds = [...new Set([...unread.map((u) => String(u._id)), ...likes.map((l) => String(l.liker)), ...interests.map((i) => String(i.user))])];
    const users = await User.find({ _id: { $in: userIds } }).select('name avatar').lean();
    const who = Object.fromEntries(users.map((u) => [String(u._id), u]));
    const person = (id) => ({
      userId: String(id),
      name: who[String(id)]?.name || 'Someone',
      avatar: who[String(id)]?.avatar || null,
    });

    const items = [
      ...unread.map((u) => ({
        id: `message-${u._id}`,
        type: 'message',
        createdAt: u.createdAt,
        unread: true,
        count: u.count,
        text: u.text,
        ...person(u._id),
      })),
      ...likes.map((l) => ({
        id: `like-${l._id}`,
        type: likedBack.has(String(l.liker)) ? 'match' : 'like',
        createdAt: l.createdAt,
        unread: l.createdAt > seen.matchesSeenAt,
        ...person(l.liker),
      })),
      ...interests.map((i) => ({
        id: `interested-${i._id}`,
        type: 'interested',
        createdAt: i.createdAt,
        unread: i.createdAt > seen.interestedSeenAt,
        postId: String(i.post),
        category: postById[String(i.post)]?.category,
        snippet: (postById[String(i.post)]?.text || '').slice(0, 60),
        ...person(i.user),
      })),
    ]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, LIMIT);

    res.json({ items });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load notifications' });
  }
});

const SEEN_FIELD = { matches: 'matchesSeenAt', interested: 'interestedSeenAt' };

// POST /api/notifications/seen  { kind: 'matches' | 'interested' } -> I've looked at them, clear that badge
router.post('/seen', auth, validate(rules.seen), async (req, res) => {
  try {
    const kind = req.body?.kind;
    if (typeof kind !== 'string' || !Object.hasOwn(SEEN_FIELD, kind)) {
      return res.status(400).json({ message: 'Unknown kind' });
    }
    await Seen.updateOne({ user: req.user.id }, { $set: { [SEEN_FIELD[kind]]: new Date() } }, { upsert: true });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save' });
  }
});

// POST /api/notifications/read-all -> mark every message read and look at matches and interest: all badges clear
router.post('/read-all', auth, async (req, res) => {
  try {
    const now = new Date();
    await Message.updateMany(
      { recipient: req.user.id, readAt: { $exists: true, $eq: null } },
      { $set: { readAt: now } }
    );
    await Seen.updateOne(
      { user: req.user.id },
      { $set: { matchesSeenAt: now, interestedSeenAt: now } },
      { upsert: true }
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not mark everything as read' });
  }
});

module.exports = router;