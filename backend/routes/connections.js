const express = require('express');
const Connection = require('../models/Connection');
const User = require('../models/User');
const Notification = require('../models/Notification');
const auth = require('../middleware/auth');
const { validate, rules } = require('../middleware/validate');
const { isBlockedBetween, hiddenUserIds } = require('../utils/blocks');
const { connectionStatus, suggestionsFor, canMessage } = require('../utils/connections');
const { notify } = require('../utils/notify');

// Professional connections (replaced the old likes and matches): one person sends a request,
// the other accepts or declines; either can remove it later.
const router = express.Router();
const PERSON_FIELDS = 'name avatar city state university verified figure demo';

const toPerson = (u) =>
  u && { id: u._id, name: u.name, avatar: u.avatar, figure: u.figure || null, place: [u.city, u.state].filter(Boolean).join(', '), university: u.university || '', verified: Boolean(u.verified), demo: Boolean(u.demo) };

// GET /api/connections -> { connections, received, sent } with the other person and since when
router.get('/', auth, async (req, res) => {
  try {
    const me = String(req.user.id);
    const hidden = new Set(await hiddenUserIds(me));
    const rows = await Connection.find({ $or: [{ requester: me }, { recipient: me }] })
      .sort({ updatedAt: -1 })
      .populate('requester', PERSON_FIELDS)
      .populate('recipient', PERSON_FIELDS)
      .lean();
    const out = { connections: [], received: [], sent: [] };
    for (const r of rows) {
      const mine = String(r.requester?._id) === me;
      const other = mine ? r.recipient : r.requester;
      if (!other || hidden.has(String(other._id))) continue;
      const item = { ...toPerson(other), since: r.status === 'accepted' ? r.acceptedAt || r.updatedAt : r.createdAt };
      if (r.status === 'accepted') out.connections.push(item);
      else (mine ? out.sent : out.received).push(item);
    }
    res.json(out);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load your connections' });
  }
});

// GET /api/connections/suggestions -> { people: [...up to 10, each with why] }
router.get('/suggestions', auth, async (req, res) => {
  try {
    res.json({ people: await suggestionsFor(req.user.id) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load suggestions' });
  }
});

// POST /api/connections/suggestions/:userId/hide -> "Not now": stop suggesting this person
router.post('/suggestions/:userId/hide', auth, validate(rules.userId), async (req, res) => {
  try {
    await User.updateOne({ _id: req.user.id }, { $addToSet: { hiddenSuggestions: req.params.userId } });
    res.json({ hidden: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not hide that suggestion' });
  }
});

// GET /api/connections/status/:userId -> { status: none | connected | sent | received, canMessage }
router.get('/status/:userId', auth, validate(rules.userId), async (req, res) => {
  try {
    const { userId } = req.params;
    if (String(userId) === String(req.user.id)) return res.json({ status: 'self', canMessage: false });
    if (await isBlockedBetween(req.user.id, userId)) return res.json({ status: 'none', canMessage: false });
    const [status, messaging] = await Promise.all([connectionStatus(req.user.id, userId), canMessage(req.user.id, userId)]);
    res.json({ status, canMessage: messaging });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not check the connection' });
  }
});

// POST /api/connections/:userId -> send a request (if they already asked me, this accepts it)
router.post('/:userId', auth, validate(rules.userId), async (req, res) => {
  try {
    const me = req.user.id;
    const { userId } = req.params;
    if (String(userId) === String(me)) return res.status(400).json({ message: 'You cannot connect with yourself' });
    const other = await User.findById(userId).select('demo').lean();
    if (!other) return res.status(404).json({ message: 'User not found' });
    if (other.demo) return res.status(403).json({ code: 'EXAMPLE_ACCOUNT', message: 'This is an example account, so it can’t get messages or requests. Find a real person to connect with!' });
    if (await isBlockedBetween(me, userId)) return res.status(403).json({ message: 'You can’t connect with this person.' });
    const io = req.app.get('io');

    const existing = await Connection.findOne({ pair: Connection.pairKey(me, userId) });
    if (existing?.status === 'accepted') return res.json({ status: 'connected' });
    if (existing && String(existing.requester) === String(me)) return res.json({ status: 'sent' });
    if (existing) {
      // They had already asked me: connecting back accepts their request
      existing.status = 'accepted';
      existing.acceptedAt = new Date();
      await existing.save();
      await notify(io, { user: userId, type: 'connection_accepted', actor: me });
      return res.json({ status: 'connected' });
    }
    try {
      await Connection.create({ requester: me, recipient: userId, pair: Connection.pairKey(me, userId) });
    } catch (err) {
      if (err.code !== 11000) throw err; // both asked at the same moment: the first one counts
      return res.json({ status: await connectionStatus(me, userId) });
    }
    await notify(io, { user: userId, type: 'connection_request', actor: me });
    res.status(201).json({ status: 'sent' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not send the request' });
  }
});

// POST /api/connections/:userId/accept -> accept their request
router.post('/:userId/accept', auth, validate(rules.userId), async (req, res) => {
  try {
    const row = await Connection.findOne({ requester: req.params.userId, recipient: req.user.id, status: 'pending' });
    if (!row) return res.status(404).json({ message: 'No request from this person' });
    row.status = 'accepted';
    row.acceptedAt = new Date();
    await row.save();
    await Notification.updateMany({ user: req.user.id, type: 'connection_request', actor: req.params.userId }, { read: true });
    await notify(req.app.get('io'), { user: req.params.userId, type: 'connection_accepted', actor: req.user.id });
    res.json({ status: 'connected' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not accept the request' });
  }
});

// POST /api/connections/:userId/decline -> decline their request (they aren't told)
router.post('/:userId/decline', auth, validate(rules.userId), async (req, res) => {
  try {
    const gone = await Connection.findOneAndDelete({ requester: req.params.userId, recipient: req.user.id, status: 'pending' });
    if (!gone) return res.status(404).json({ message: 'No request from this person' });
    await Notification.updateMany({ user: req.user.id, type: 'connection_request', actor: req.params.userId }, { read: true });
    res.json({ status: 'none' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not decline the request' });
  }
});

// DELETE /api/connections/:userId -> remove a connection, or cancel a request I sent
router.delete('/:userId', auth, validate(rules.userId), async (req, res) => {
  try {
    const me = req.user.id;
    const row = await Connection.findOne({ pair: Connection.pairKey(me, req.params.userId) });
    const mine = row && (row.status === 'accepted' || String(row.requester) === String(me));
    if (!mine) return res.status(404).json({ message: 'You are not connected with this person' });
    await row.deleteOne();
    if (row.status === 'pending') {
      // A cancelled request disappears from their notifications too
      await Notification.deleteMany({ user: req.params.userId, type: 'connection_request', actor: me });
    }
    req.app.get('io')?.to(`user:${req.params.userId}`).emit('notify', { type: 'connection_removed' });
    res.json({ status: 'none' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not remove the connection' });
  }
});

module.exports = router;
