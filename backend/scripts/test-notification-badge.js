// The Notifications badge counts exactly what the panel shows: a notification about a post that
// was deleted or held back (or a campus event that's gone) is in neither. Deleting a post also
// deletes the notifications about it. Backend must be running:
//   node scripts/test-notification-badge.js
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Post = require('../models/Post');
const Notification = require('../models/Notification');

const API = process.env.API || 'http://localhost:5000';
let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};
async function call(method, url, token) {
  const res = await fetch(`${API}${url}`, { method, headers: { Authorization: `Bearer ${token}` } });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const [me, poster] = await Promise.all(['user7@seed.test', 'user13@seed.test'].map((email) => User.findOne({ email }).lean()));
  const tme = jwt.sign({ id: me._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const tposter = jwt.sign({ id: poster._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  await Notification.updateMany({ user: me._id }, { read: true }); // start from nothing new
  const posts = await Post.create([
    { author: poster._id, category: 'Music', text: 'badge test live post', status: 'live' },
    { author: poster._id, category: 'Music', text: 'badge test held post', status: 'pending' },
    { author: poster._id, category: 'Music', text: 'badge test deleted post', status: 'live' },
  ]);
  const [live, held, gone] = posts;
  try {
    await Notification.create([
      { user: me._id, type: 'post_fits_skills', actor: poster._id, post: live._id, text: 'live' },
      { user: me._id, type: 'post_fits_skills', actor: poster._id, post: held._id, text: 'held' },
      { user: me._id, type: 'post_fits_skills', actor: poster._id, post: gone._id, text: 'gone' },
      { user: me._id, type: 'post_fits_skills', actor: poster._id, post: new mongoose.Types.ObjectId(), text: 'never existed' },
    ]);
    await Post.deleteOne({ _id: gone._id }); // removed without the app (like a test or an admin script)
    const badge = (await call('GET', '/api/notifications', tme)).data;
    const panel = (await call('GET', '/api/notifications/recent', tme)).data.items.filter((i) => i.unread && i.type === 'post_fits_skills');
    check(panel.length === 1 && panel[0].postId === String(live._id), 'the panel only shows the notification whose post is live');
    check(badge.notifications === 1, `and the badge counts the same (${badge.notifications})`);

    // Deleting a post in the app removes its notifications
    const del = await call('DELETE', `/api/posts/${live._id}`, tposter);
    check(del.status === 200 && !(await Notification.exists({ post: live._id })), 'deleting a post deletes the notifications about it');
    check((await call('GET', '/api/notifications', tme)).data.notifications === 0, 'so the badge clears');
    const page = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', '..', 'frontend', 'src', 'pages', 'Notifications.jsx'), 'utf8');
    check(/<NotificationSettings/.test(page) && /setShowSettings/.test(page), 'the Notifications page has its settings right there (Settings button)');
  } finally {
    await Notification.deleteMany({ user: me._id, text: { $in: ['live', 'held', 'gone', 'never existed'] } });
    await Post.deleteMany({ _id: { $in: posts.map((p) => p._id) } });
    await mongoose.disconnect();
  }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
