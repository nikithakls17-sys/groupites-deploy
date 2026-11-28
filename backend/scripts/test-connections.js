// Connections (replaced liking people and matches; built on Vishnu's connections work):
// Connect -> Accept / Decline -> Remove, the My connections / Requests / Sent lists,
// "People you may want to know" with a reason, blocking, who can message whom, turning old
// matches into connections, and campus-event notifications. Run with the backend running:
//   node scripts/test-connections.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Connection = require('../models/Connection');
const Notification = require('../models/Notification');
const CampusEvent = require('../models/CampusEvent');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};
async function call(method, url, token, body) {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const ids = (list) => (list || []).map((p) => String(p.id));

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const users = await User.find({ email: { $in: ['user5@seed.test', 'user6@seed.test', 'user7@seed.test', 'user12@seed.test'] } }).lean();
  const by = Object.fromEntries(users.map((u) => [u.email.split('@')[0], u]));
  const [a, b, c, d] = ['user5', 'user6', 'user7', 'user12'].map((k) => by[k]);
  const token = (u) => jwt.sign({ id: u._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const [ta, tb, tc, td] = [a, b, c, d].map(token);
  const people = [a, b, c, d].map((u) => u._id);
  const savedSettings = await User.find({ _id: { $in: people } }).select('notificationSettings interests hiddenSuggestions').lean();
  const clean = async () => {
    await Connection.deleteMany({ $or: [{ requester: { $in: people } }, { recipient: { $in: people } }], pair: { $in: [a, b, c, d].flatMap((x) => [a, b, c, d].map((y) => Connection.pairKey(x._id, y._id))) } });
    await Notification.deleteMany({ user: { $in: people }, type: { $in: ['connection_request', 'connection_accepted', 'campus_event'] } });
    await mongoose.connection.db.collection('blocks').deleteMany({ blocker: { $in: people }, blocked: { $in: people } });
  };
  try {
    await clean();

    // --- The old likes and matches are gone
    check((await call('GET', '/api/likes', ta)).status === 404, 'liking people is gone (/api/likes)');
    check((await call('GET', '/api/likes/matches', ta)).status === 404, 'and so are matches');

    // --- Connect -> Accept
    const sent = await call('POST', `/api/connections/${b._id}`, ta);
    check(sent.status === 201 && sent.data.status === 'sent', 'Connect sends a request');
    check((await call('POST', `/api/connections/${b._id}`, ta)).data.status === 'sent', 'pressing Connect again changes nothing');
    check((await call('GET', `/api/connections/status/${b._id}`, ta)).data.status === 'sent', 'my side says "Requested"');
    check((await call('GET', `/api/connections/status/${a._id}`, tb)).data.status === 'received', 'their side says they can Accept');
    const lists = (await call('GET', '/api/connections', tb)).data;
    check(ids(lists.received).includes(String(a._id)), 'the request is under Requests');
    check(ids((await call('GET', '/api/connections', ta)).data.sent).includes(String(b._id)), 'and under Sent for me');
    check(await Notification.exists({ user: b._id, type: 'connection_request', actor: a._id }), 'they get a "wants to connect" notification');
    check((await call('GET', '/api/notifications', tb)).data.connections >= 1, 'and a badge for requests waiting');

    const ok = await call('POST', `/api/connections/${a._id}/accept`, tb);
    check(ok.status === 200 && ok.data.status === 'connected', 'Accept connects us');
    check(ids((await call('GET', '/api/connections', ta)).data.connections).includes(String(b._id)), 'we are both under My connections');
    check(await Notification.exists({ user: a._id, type: 'connection_accepted', actor: b._id }), 'I’m told they accepted');

    // --- Remove
    const gone = await call('DELETE', `/api/connections/${b._id}`, ta);
    check(gone.status === 200 && (await call('GET', `/api/connections/status/${b._id}`, ta)).data.status === 'none', 'Remove ends the connection');

    // --- Decline, and cancelling a sent request
    await call('POST', `/api/connections/${a._id}`, tc);
    const no = await call('POST', `/api/connections/${c._id}/decline`, ta);
    check(no.status === 200 && !(await Connection.exists({ pair: Connection.pairKey(a._id, c._id) })), 'Decline removes the request (they aren’t told)');
    await call('POST', `/api/connections/${d._id}`, tc);
    await call('DELETE', `/api/connections/${d._id}`, tc);
    check(!(await Notification.exists({ user: d._id, type: 'connection_request', actor: c._id })), 'a cancelled request disappears from their notifications');
    check((await call('POST', `/api/connections/${a._id}`, ta)).status === 400, 'you can’t connect with yourself');

    // --- Who can message whom
    await call('POST', `/api/connections/${d._id}`, ta);
    await call('POST', `/api/connections/${a._id}/accept`, td);
    const dm = await call('POST', '/api/messages', ta, { recipientId: String(d._id), text: 'hi from a connection' });
    check(dm.status === 201, `connections can message each other (${dm.status})`);
    const stranger = await call('POST', '/api/messages', tb, { recipientId: String(c._id), text: 'hi stranger' });
    check(stranger.status === 403 && stranger.data.code === 'NOT_CONNECTED', 'people who aren’t connected (and share no group chat) can’t');
    await mongoose.connection.db.collection('messages').deleteMany({ text: { $in: ['hi from a connection', 'hi stranger'] } });

    // --- People you may want to know
    await User.updateOne({ _id: a._id }, { $set: { interests: ['pottery', 'guitar'] }, $pull: { hiddenSuggestions: { $in: people } } });
    await User.updateOne({ _id: c._id }, { $set: { interests: ['Pottery', 'hiking'] } });
    const sugg = (await call('GET', '/api/connections/suggestions', ta)).data.people || [];
    const forC = sugg.find((p) => String(p.id) === String(c._id));
    check(Boolean(forC) && /shared skill/.test(forC.why) && /pottery/i.test(forC.why), `suggestions say why (“${forC?.why}”)`);
    check(!ids(sugg).includes(String(d._id)), 'connections aren’t suggested');
    check(sugg.every((p) => typeof p.why === 'string' && p.why), 'every suggestion has a reason');
    await call('POST', `/api/blocks/${c._id}`, ta);
    const afterBlock = (await call('GET', '/api/connections/suggestions', ta)).data.people || [];
    check(!ids(afterBlock).includes(String(c._id)), 'blocked people are never suggested');
    check((await call('POST', `/api/connections/${c._id}`, ta)).status === 403, 'and you can’t connect with them');
    await call('DELETE', `/api/blocks/${c._id}`, ta);
    await call('POST', `/api/connections/suggestions/${c._id}/hide`, ta);
    check(!ids((await call('GET', '/api/connections/suggestions', ta)).data.people).includes(String(c._id)), '"Not now" hides a suggestion');

    // --- Old matches become connections
    const likes = mongoose.connection.db.collection('likes');
    const t = new Date();
    await likes.insertMany([{ liker: b._id, liked: c._id, createdAt: t }, { liker: c._id, liked: b._id, createdAt: t }, { liker: b._id, liked: d._id, createdAt: t }]);
    const { convertMatches } = require('../utils/connections');
    await convertMatches();
    check((await Connection.findOne({ pair: Connection.pairKey(b._id, c._id) }).lean())?.status === 'accepted', 'a match (liked both ways) became a connection');
    check(!(await Connection.exists({ pair: Connection.pairKey(b._id, d._id) })), 'a one-way like did not');
    const again = await convertMatches();
    check(again === 0, 'running it again adds nothing');
    await likes.deleteMany({ liker: { $in: people }, liked: { $in: people } });

    // --- Campus events that fit my skills (max 3 a day, can be turned off)
    const { notifyCampusEvents, EVENTS_PER_DAY } = require('../utils/notify');
    const domain = `notify-test-${Date.now()}.edu`;
    await User.updateOne({ _id: a._id }, { verified: true, universityDomain: domain });
    const evs = await CampusEvent.create(
      [0, 1, 2, 3, 4].map((i) => ({ domain, feedUrl: 'https://x.edu/c.ics', uid: `n${i}`, title: `Pottery night ${i}`, start: new Date(Date.now() + (i + 1) * 3600e3), tags: ['pottery'], cards: ['Arts & Crafts'] }))
    );
    await notifyCampusEvents(domain, evs);
    const got = await Notification.countDocuments({ user: a._id, type: 'campus_event' });
    check(got === EVENTS_PER_DAY, `campus events that fit my skills notify me, at most ${EVENTS_PER_DAY} a day (${got})`);
    const recent = (await call('GET', '/api/notifications/recent', ta)).data.items || [];
    check(recent.some((i) => i.type === 'campus_event' && /Pottery night/.test(i.eventTitle)), 'they show in the notifications panel');
    await Notification.deleteMany({ user: a._id, type: 'campus_event' });
    await call('PUT', '/api/notifications/settings', ta, { campus_event: false });
    await notifyCampusEvents(domain, evs);
    check((await Notification.countDocuments({ user: a._id, type: 'campus_event' })) === 0, 'switched off in Settings: none are sent');
    await call('PUT', '/api/notifications/settings', ta, { campus_event: true });
    await CampusEvent.deleteMany({ domain });

    // --- Frontend
    check(fs.existsSync(path.join(FRONTEND, 'pages/Connections.jsx')) && /My connections/.test(read('pages/Connections.jsx')) && /Requests/.test(read('pages/Connections.jsx')) && /Sent/.test(read('pages/Connections.jsx')), 'Connections page with My connections, Requests and Sent');
    check(/People you may want to know/.test(read('pages/Connections.jsx')), 'and People you may want to know');
    check(!fs.existsSync(path.join(FRONTEND, 'pages/Matches.jsx')) && !fs.existsSync(path.join(FRONTEND, 'components/LikeButton.jsx')), 'no Matches page or like-a-person button');
    const all = ['App.jsx', 'pages/Feed.jsx', 'pages/PostPage.jsx', 'pages/UserProfile.jsx', 'pages/Me.jsx', 'components/SideNav.jsx', 'pages/Notifications.jsx'].map(read).join('\n');
    check(!/\/api\/likes|Liked you|Unmatch|badges\.matches/.test(all), 'no "Liked you", Unmatch or Matches badge left');
    check(/ConnectButton/.test(read('pages/UserProfile.jsx')) && /ConnectButton/.test(read('pages/Feed.jsx')), 'Connect on profiles and posts');
  } finally {
    await clean();
    for (const s of savedSettings) await User.updateOne({ _id: s._id }, { notificationSettings: s.notificationSettings, interests: s.interests, hiddenSuggestions: s.hiddenSuggestions || [] });
    await User.updateOne({ _id: a._id }, { verified: a.verified, universityDomain: a.universityDomain || '' });
    await mongoose.disconnect();
  }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
