// Example data (scripts/seed-demo.js): only @demo.groupites accounts and their own things are added
// or removed; about 20 people in Warrensburg, nearby, Hyderabad and further away; every colour in
// Warrensburg; realistic posts over the next two weeks; "free now" statuses; an "Example" tag; and
// example accounts can't be messaged, joined, connected with or logged into.
// Only runs the script against a LOCAL database (never the shared Atlas one). Backend must be running:
//   node scripts/test-demo-seed.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Post = require('../models/Post');
const FreeNow = require('../models/FreeNow');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
const EMAIL = /@demo\.groupites$/;
const DAY = 24 * 3600e3;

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
const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, 'seed-demo.js'), ...args], { encoding: 'utf8', env: process.env });

(async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  check(/seed-demo\.js$/.test(pkg.scripts['seed:demo']) && /seed-demo\.js --remove$/.test(pkg.scripts['seed:demo:remove']), 'npm run seed:demo and seed:demo:remove');
  const local = /^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(process.env.MONGO_URI || '');
  if (!local) {
    console.log('(MONGO_URI is not a local database: skipping the checks that run the script)');
    console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
    process.exit(failed ? 1 : 0);
  }

  await mongoose.connect(process.env.MONGO_URI);
  const others = await User.countDocuments({ email: { $not: EMAIL } });
  const otherPosts = await Post.countDocuments({ author: { $in: (await User.find({ email: { $not: EMAIL } }).select('_id').lean()).map((u) => u._id) } });

  const first = run();
  check(first.status === 0 && /Added 20 example accounts/.test(first.stdout), `seed:demo adds the example accounts (${first.stdout.trim()})`);
  const again = run();
  check(again.status === 0 && /Replaced 20 earlier example accounts/.test(again.stdout), 'running it again replaces them');

  const people = await User.find({ email: EMAIL }).lean();
  check(people.length === 20 && people.every((u) => u.demo === true), `20 example accounts, no duplicates (${people.length})`);
  check((await User.countDocuments({ email: { $not: EMAIL } })) === others, 'nobody else was added, changed or removed');
  const town = (c) => people.filter((u) => u.city === c).length;
  check(town('Warrensburg') === 10, `10 in Warrensburg (${town('Warrensburg')})`);
  check(town('Kansas City') + town("Lee's Summit") + town('Sedalia') === 3, '3 nearby (Kansas City, Lee’s Summit, Sedalia)');
  check(town('Hyderabad') === 3, '3 in Hyderabad');
  check(town('Chicago') + town('Austin') + town('New York') + town('Bengaluru') === 4, '4 further away (Chicago, Austin, New York, Bangalore)');
  const colours = new Set(people.filter((u) => u.city === 'Warrensburg').map((u) => u.figure.color));
  check(colours.size === 8, `Warrensburg shows every colour (${colours.size} of 8)`);
  check(people.every((u) => u.interests.length >= 3 && u.figure?.body), 'everyone has a character and skills');

  const posts = await Post.find({ author: { $in: people.map((u) => u._id) } }).lean();
  check(posts.length >= 25, `realistic posts (${posts.length})`);
  check(posts.some((p) => p.mode === 'online') && posts.some((p) => p.mode === 'in-person'), 'a mix of online and in person');
  const dated = posts.filter((p) => p.eventDate);
  check(dated.length > 20 && dated.every((p) => p.eventDate > Date.now() && p.eventDate < Date.now() + 14 * DAY), 'dates over the next two weeks');
  check(new Set(posts.map((p) => p.peopleNeededMax)).size >= 4, 'different numbers of people needed');
  check(posts.some((p) => /hackathon/i.test(p.text) && p.peopleNeededMax === 1), 'including a hackathon team that needs 1 more');
  const byId = Object.fromEntries(people.map((u) => [String(u._id), u]));
  const crafts = posts.filter((p) => p.category === 'Arts & Crafts' && byId[String(p.author)].city === 'Warrensburg' && p.mode === 'in-person');
  check(crafts.length >= 5 && new Set(crafts.map((p) => String(p.author))).size === crafts.length, `at least 5 Arts & Crafts posts around UCM, each from a different person (${crafts.length})`);
  check(crafts.every((p) => p.eventDate > Date.now() && p.eventDate < Date.now() + 14 * DAY), 'all within the next two weeks');
  check(['paint', 'crochet', 'pottery', 'one more', 'skill swap'].every((w) => crafts.some((p) => p.text.toLowerCase().includes(w))), 'painting, crochet, pottery, "need one more" and a skill swap');
  const pictured = crafts.filter((p) => p.images?.length);
  check(pictured.length >= 1 && /^(https:\/\/res\.cloudinary\.com\/|data:image\/(jpeg|webp|png);base64,)/.test(pictured[0].images[0]), 'one has a picture, stored where the app keeps post photos');
  check(posts.filter((p) => p.mode === 'in-person').every((p) => p.location?.lat), 'in-person posts are on the map');
  check((await FreeNow.countDocuments({ user: { $in: people.map((u) => u._id) } })) >= 4, 'some are “free right now”');

  // The app treats them as examples
  const login = await call('POST', '/api/auth/login', null, { email: 'maya@demo.groupites', password: 'Password123' });
  check(login.status !== 200, 'nobody can log in as an example account');
  const me = await User.findOne({ email: 'user13@seed.test' }).lean();
  const t = jwt.sign({ id: me._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const maya = people.find((u) => u.email === 'maya@demo.groupites');
  const mayaPost = posts.find((p) => String(p.author) === String(maya._id));
  check((await call('POST', '/api/messages', t, { recipientId: String(maya._id), text: 'hi' })).data.code === 'EXAMPLE_ACCOUNT', 'example accounts can’t be messaged');
  check((await call('PUT', `/api/posts/${mayaPost._id}/interested`, t)).status === 403, 'their posts can’t be joined');
  check((await call('POST', `/api/connections/${maya._id}`, t)).status === 403, 'and they can’t be connected with');
  check((await call('GET', `/api/posts/${mayaPost._id}`, t)).data.author?.demo === true, 'posts say they’re from an example account');
  check((await call('GET', `/api/users/${maya._id}`, t)).data.demo === true, 'and so do profiles');
  const sugg = (await call('GET', '/api/connections/suggestions', t)).data.people || [];
  check(!sugg.some((p) => EMAIL.test(p.email || '') || people.some((u) => String(u._id) === String(p.id))), 'they’re never suggested as people to know');
  check(/demo=/.test(read('components/LivingMap.jsx')) && /Example/.test(read('components/VerifiedBadge.jsx')) && /author\.demo/.test(read('pages/Feed.jsx')), 'the map, posts and profiles show an “Example” tag');

  // Remove
  const gone = run('--remove');
  check(gone.status === 0 && (await User.countDocuments({ email: EMAIL })) === 0 && (await Post.countDocuments({ _id: { $in: posts.map((p) => p._id) } })) === 0, 'seed:demo:remove deletes every example account and post');
  check((await User.countDocuments({ email: { $not: EMAIL } })) === others, 'and nothing else');
  const otherIds = (await User.find({ email: { $not: EMAIL } }).select('_id').lean()).map((u) => u._id);
  check((await Post.countDocuments({ author: { $in: otherIds } })) === otherPosts, 'other people’s posts are untouched');

  run(); // leave the example data in place for the local app
  await mongoose.disconnect();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch(async (err) => {
  console.error('FAIL test crashed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
