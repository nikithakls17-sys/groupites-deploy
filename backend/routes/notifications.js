const express = require('express');
const mongoose = require('mongoose');
const Message = require('../models/Message');
const Seen = require('../models/Seen');
const Post = require('../models/Post');
const Interest = require('../models/Interest');
const User = require('../models/User');
const Connection = require('../models/Connection');
const Notification = require('../models/Notification');
const auth = require('../middleware/auth');
const { hiddenUserIds } = require('../utils/blocks');
const { validate, rules } = require('../middleware/validate');

// Notifications. Six kinds, each can be switched off in Settings > Notifications:
//   message              unread direct messages (worked out from messages)
//   interested           someone pressed Interested on my post (worked out from interest)
//   connection_request   someone wants to connect          (stored, models/Notification.js)
//   connection_accepted  someone accepted my request       (stored)
//   post_fits_skills     a new post matches my skill tags  (stored, utils/notify.js)
//   connection_post      a connection posted something     (stored)
//   campus_event         a new event at my university fits my skills (stored, at most 3 a day)
const router = express.Router();
const LIMIT = 30; // items in the notifications panel
const KINDS = ['message', 'interested', 'connection_request', 'connection_accepted', 'post_fits_skills', 'connection_post', 'campus_event'];
// Always on (answers to something you asked for): your university's calendar got connected
// reminders follow their own settings (Settings > Notifications > Reminders, and per plan)
const ALWAYS = ['calendar_connected', 'reminder', 'plan_changed'];
const shownTypes = (on) => [...KINDS.filter((k) => on[k]), ...ALWAYS];
const toId = (id) => new mongoose.Types.ObjectId(id);

// When this person last looked at who is interested in their posts. First time ever: from now on,
// so old interest doesn't show up as new. (matchesSeenAt is the older name of the same start.)
async function loadSeen(userId) {
  const seen = await Seen.findOneAndUpdate(
    { user: userId },
    { $setOnInsert: { matchesSeenAt: new Date() } },
    { upsert: true, returnDocument: 'after' }
  ).lean();
  return { interestedSeenAt: seen.interestedSeenAt || seen.matchesSeenAt || new Date() };
}

const settingsOf = async (userId) => {
  const u = await User.findById(userId).select('notificationSettings').lean();
  return Object.fromEntries(KINDS.map((k) => [k, u?.notificationSettings?.[k] !== false]));
};
const myPosts = (userId) => Post.find({ author: userId }).select('category text').lean();

// The panel leaves out notifications about posts that were removed or are held back by moderation,
// and campus events no longer on the calendar. The badge uses the same rule, so it never counts
// something the panel doesn't show.
const visible = (n) =>
  (!['post_fits_skills', 'connection_post'].includes(n.type) || (n.post && (!n.post.status || n.post.status === 'live'))) &&
  (n.type !== 'campus_event' || n.event);

// Unread stored notifications that the panel would show -> how many
async function unreadStored(me, on, hidden) {
  const rows = await Notification.find({ user: me, read: false, type: { $in: shownTypes(on) }, actor: { $nin: hidden } })
    .select('type post event')
    .limit(500)
    .populate('post', 'status')
    .populate('event', '_id')
    .lean();
  return rows.filter(visible).length;
}

// GET /api/notifications -> the side-menu badges
//   { messages, connections, notifications, interested }
//   messages:      unread direct messages (always counted: it's the inbox)
//   connections:   connection requests waiting for my answer
//   notifications: everything new in the panel (only the kinds I have switched on)
router.get('/', auth, async (req, res) => {
  try {
    const me = req.user.id;
    const [hidden, seen, on] = await Promise.all([hiddenUserIds(me), loadSeen(me), settingsOf(me)]);

    // Only messages that have a readAt field set to null are unread: older messages have no field, so they count as read
    const messages = await Message.countDocuments({ recipient: me, sender: { $nin: hidden }, readAt: { $exists: true, $eq: null } });
    const connections = await Connection.countDocuments({ recipient: me, status: 'pending', requester: { $nin: hidden } });
    const posts = await myPosts(me);
    const interested = posts.length
      ? await Interest.countDocuments({ post: { $in: posts.map((p) => p._id) }, user: { $nin: hidden }, createdAt: { $gt: seen.interestedSeenAt } })
      : 0;
    const stored = await unreadStored(me, on, hidden);
    const notifications = stored + (on.interested ? interested : 0) + (on.message ? messages : 0);
    res.json({ messages, connections, notifications, interested: on.interested ? interested : 0 });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load notifications' });
  }
});

// GET /api/notifications/recent -> { items: [...] } newest first, at most LIMIT
// Every item: { id, type, createdAt, unread, userId, name, avatar, ... }
//   message: + text, count       interested: + postId, category, snippet
//   connection_request / connection_accepted: the person
//   post_fits_skills / connection_post: + postId, category, text
// Messages show only while unread; the other kinds stay and turn "read".
router.get('/recent', auth, async (req, res) => {
  try {
    const me = req.user.id;
    const [hidden, seen, on] = await Promise.all([hiddenUserIds(me), loadSeen(me), settingsOf(me)]);
    const hiddenIds = hidden.map(toId);

    const unread = on.message
      ? await Message.aggregate([
          { $match: { recipient: toId(me), sender: { $nin: hiddenIds }, $expr: { $eq: [{ $type: '$readAt' }, 'null'] } } },
          { $sort: { createdAt: -1 } },
          { $group: { _id: '$sender', count: { $sum: 1 }, text: { $first: '$text' }, createdAt: { $first: '$createdAt' } } },
          { $sort: { createdAt: -1 } },
          { $limit: LIMIT },
        ])
      : [];

    const posts = await myPosts(me);
    const postById = Object.fromEntries(posts.map((p) => [String(p._id), p]));
    const interests =
      on.interested && posts.length
        ? await Interest.find({ post: { $in: posts.map((p) => p._id) }, user: { $nin: hidden } }).sort({ createdAt: -1 }).limit(LIMIT).lean()
        : [];

    const stored = await Notification.find({ user: me, type: { $in: shownTypes(on) }, actor: { $nin: hidden } })
      .sort({ createdAt: -1 })
      .limit(LIMIT)
      .populate('post', 'category text status')
      .populate('event', 'title start allDay')
      .lean();

    // The people involved (name and picture only, never email or password)
    const userIds = [...new Set([...unread.map((u) => String(u._id)), ...interests.map((i) => String(i.user)), ...stored.filter((n) => n.actor).map((n) => String(n.actor))])];
    const users = await User.find({ _id: { $in: userIds } }).select('name avatar figure').lean();
    const who = Object.fromEntries(users.map((u) => [String(u._id), u]));
    const person = (id) => ({ userId: String(id), name: who[String(id)]?.name || 'Someone', avatar: who[String(id)]?.avatar || null, figure: who[String(id)]?.figure || null });

    const items = [
      ...unread.map((u) => ({ id: `message-${u._id}`, type: 'message', createdAt: u.createdAt, unread: true, count: u.count, text: u.text, ...person(u._id) })),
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
      // Posts that were removed or are held back by moderation are left out
      ...stored
        .filter(visible)
        .map((n) => ({
          id: `n-${n._id}`,
          type: n.type,
          createdAt: n.createdAt,
          unread: !n.read,
          text: n.text,
          ...(n.post && { postId: String(n.post._id), category: n.post.category }),
          ...(n.event && { eventId: String(n.event._id), eventTitle: n.event.title, eventStart: n.event.start }),
          ...(n.plan && { planId: String(n.plan) }),
          ...(n.actor ? person(n.actor) : { userId: null, name: '', avatar: null }),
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

// POST /api/notifications/seen  { kind: 'interested' | 'updates' } -> I've looked at them
router.post('/seen', auth, validate(rules.seen), async (req, res) => {
  try {
    const kind = req.body?.kind;
    if (kind === 'interested') {
      await Seen.updateOne({ user: req.user.id }, { $set: { interestedSeenAt: new Date() } }, { upsert: true });
    } else if (kind === 'updates') {
      await Notification.updateMany({ user: req.user.id, read: false }, { read: true });
    } else {
      return res.status(400).json({ message: 'Unknown kind' });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save' });
  }
});

// POST /api/notifications/read-all -> every message read, everything looked at: all badges clear
// (connection requests still wait for Accept / Decline on the Connections page)
router.post('/read-all', auth, async (req, res) => {
  try {
    const now = new Date();
    await Message.updateMany({ recipient: req.user.id, readAt: { $exists: true, $eq: null } }, { $set: { readAt: now } });
    await Seen.updateOne({ user: req.user.id }, { $set: { matchesSeenAt: now, interestedSeenAt: now } }, { upsert: true });
    await Notification.updateMany({ user: req.user.id, read: false }, { read: true });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not mark everything as read' });
  }
});

// GET /api/notifications/settings -> { message: true, interested: true, ... }
router.get('/settings', auth, async (req, res) => {
  try {
    res.json(await settingsOf(req.user.id));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load your notification settings' });
  }
});

// PUT /api/notifications/settings  { post_fits_skills: false, ... } -> the saved settings
router.put('/settings', auth, async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const unknown = Object.keys(body).filter((k) => !KINDS.includes(k));
    if (unknown.length) return res.status(400).json({ message: `Unknown notification kind: ${unknown[0]}` });
    if (Object.values(body).some((v) => typeof v !== 'boolean')) return res.status(400).json({ message: 'Each setting must be true or false' });
    if (!Object.keys(body).length) return res.status(400).json({ message: 'Nothing to change' });
    const set = Object.fromEntries(Object.entries(body).map(([k, v]) => [`notificationSettings.${k}`, v]));
    await User.updateOne({ _id: req.user.id }, { $set: set });
    res.json(await settingsOf(req.user.id));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save your notification settings' });
  }
});

module.exports = router;
module.exports.KINDS = KINDS;
