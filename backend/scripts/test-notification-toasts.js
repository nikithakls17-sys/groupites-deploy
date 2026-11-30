// Live pop-ups (toasts): a new notification reaches the browser live, the list the pop-up reads
// has the sender's name and stick figure, and kinds switched off in settings never appear.
// Backend must be running:
//   node scripts/test-notification-toasts.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { io } = require('socket.io-client');
const User = require('../models/User');
const Notification = require('../models/Notification');

const API = process.env.API || 'http://localhost:5000';
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', rel), 'utf8');
let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};
async function call(method, url, token, body) {
  const res = await fetch(`${API}${url}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const stamp = Date.now();
  const [me, taylor, avery] = await User.create(
    ['me', 'taylor', 'avery'].map((n) => ({ email: `toast-${n}-${stamp}@example.com`, password: 'x', name: `Toast ${n}`, verified: true }))
  );
  const tok = (u) => jwt.sign({ id: u._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const socket = io(API, { auth: { token: tok(me) }, transports: ['websocket'] });
  const db = mongoose.connection.db;
  try {
    await new Promise((ok, fail) => {
      socket.on('connect', ok);
      setTimeout(() => fail(new Error('socket did not connect')), 5000);
    });
    const arrived = new Promise((ok) => socket.once('notify', ok));
    check((await call('POST', `/api/connections/${me._id}`, tok(taylor))).status === 201, 'Taylor asks to connect');
    const live = await Promise.race([arrived, new Promise((r) => setTimeout(() => r(null), 3000))]);
    check(live?.type === 'connection_request', 'the browser hears about it live (no reload)');

    const items = (await call('GET', '/api/notifications/recent', tok(me))).data.items || [];
    const req = items.find((i) => i.type === 'connection_request' && i.userId === String(taylor._id));
    check(req && req.unread && req.name === 'Toast taylor', 'the pop-up has the sender’s name');
    check(req && req.figure && typeof req.figure === 'object', 'and the sender’s stick figure');
    check(req && !('email' in req) && !('password' in req), 'but never their email or password');

    // Switched off in settings: never stored, so never pops up
    check((await call('PUT', '/api/notifications/settings', tok(me), { connection_request: false })).status === 200, 'switching connection requests off');
    await call('POST', `/api/connections/${me._id}`, tok(avery));
    const after = (await call('GET', '/api/notifications/recent', tok(me))).data.items || [];
    check(!after.some((i) => i.type === 'connection_request' && i.userId === String(avery._id)), 'a switched-off kind doesn’t appear, so it doesn’t pop up');

    const toasts = read('components/NotificationToasts.jsx');
    const app = read('App.jsx');
    check(/SHOW_MS = 4000/.test(toasts) && /<StickFigure/.test(toasts), 'the pop-up shows for 4 seconds with the stick figure');
    check(/openNotification\(t, handlers\)/.test(toasts) && /openNotification\(item/.test(read('pages/Notifications.jsx')), 'clicking it opens the notification, the same way as on the Notifications page');
    check(/p !== 'notifications'/.test(toasts) && /seen\.current = new Set/.test(toasts), 'nothing pops up for what was already there, or on the Notifications page');
    check(/<NotificationToasts/.test(app), 'the pop-ups are on every page');
    const css = read('components/NotificationToasts.css');
    check(/var\(--surface\)/.test(css) && /min-width: 640px/.test(css) && /prefers-reduced-motion/.test(css), 'theme colours, phone and desktop layouts, reduced motion');
  } finally {
    socket.disconnect();
    const ids = [me._id, taylor._id, avery._id];
    await db.collection('connections').deleteMany({ $or: [{ requester: { $in: ids } }, { recipient: { $in: ids } }] });
    await Notification.deleteMany({ $or: [{ user: { $in: ids } }, { actor: { $in: ids } }] });
    await User.deleteMany({ _id: { $in: ids } });
    await mongoose.disconnect();
  }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
