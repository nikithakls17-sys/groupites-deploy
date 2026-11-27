// The 3D map on Home: post figures at the post's spot, "I'm free right now", privacy and speed.
// Run with the backend running:
//   node scripts/test-living-map.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const mongoose = require('mongoose');
const places = require('../utils/mapPlaces');
const Post = require('../models/Post');
const User = require('../models/User');
const FreeNow = require('../models/FreeNow');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
const STAMP = `map-test-${Date.now()}`;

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
async function login(n) {
  const { data } = await call('POST', '/api/auth/login', null, { email: `user${n}@seed.test`, password: 'Password123' });
  return { token: data.token, id: JSON.parse(Buffer.from(data.token.split('.')[1], 'base64url').toString()).id };
}
// Meters between two points (haversine)
function meters(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

(async () => {
  // --- Spots are always moved away from the real place ---
  const campus = { lat: 38.7628, lng: -93.736 };
  const near = Array.from({ length: 300 }, () => meters(campus, places.freeSpot(campus)));
  check(near.every((m) => m >= 148 && m <= 252), `"I'm free" spots are 150-250 m away (${Math.round(Math.min(...near))}-${Math.round(Math.max(...near))} m)`);
  const here = Array.from({ length: 300 }, () => meters(campus, places.spotForNewPost('x', null, campus)));
  check(here.every((m) => m >= 148 && m <= 302), '"Where I am now" posts are moved 150-300 m');
  const city = places.cityspotFor('post-1', campus);
  check(meters(campus, city) >= 298 && meters(campus, city) <= 1202, 'default post spots are 300-1200 m from the city centre');
  check(JSON.stringify(places.cityspotFor('post-1', campus)) === JSON.stringify(city), 'an older post keeps the same spot every time');
  check(places.cityspotFor('post-1', {}) === null, 'no city: no spot');
  check(places.topicFromText({ text: 'Pottery workshop this Saturday at the art building, bring clay!', category: 'Arts' }) === 'Pottery workshop this', 'bubble words come from the start of the post');
  check(places.topicFromText({ text: '', category: 'Music' }) === 'Music', 'an empty post uses its card');
  check(places.cleanTopic('a'.repeat(40)) === null && places.cleanTopic(' hackathon team ') === 'hackathon team', 'AI bubble words are checked');

  // --- Bubble text (frontend util) ---
  const { bubbleText, freeText } = await import(pathToFileURL(path.join(FRONTEND, 'utils', 'bubble.js')).href);
  const now = new Date(2026, 10, 26, 12, 0); // a Thursday
  check(bubbleText({ topic: 'hackathon', spotsLeft: 1 }, now) === 'Need 1 more for hackathon!', 'one spot left: "Need 1 more for hackathon!"');
  check(bubbleText({ topic: 'Pottery', eventDate: new Date(2026, 10, 28, 14, 0).toISOString(), spotsLeft: 2 }, now) === 'Pottery Sat 2pm, 2 spots', '"Pottery Sat 2pm, 2 spots"');
  check(bubbleText({ topic: 'Board games', eventDate: null, spotsLeft: null }, now) === 'Board games', 'no time or spots: just the words');
  check(freeText({ activity: 'coffee', until: new Date(2026, 10, 26, 17, 0).toISOString() }) === 'Free for coffee till 5', '"Free for coffee till 5"');

  // --- GET /api/map ---
  await mongoose.connect(process.env.MONGO_URI);
  const taylor = await login(13);
  const jordan = await login(14);
  const map = await call('GET', '/api/map', taylor.token);
  check(map.status === 200 && Array.isArray(map.data.posts) && Array.isArray(map.data.free), 'GET /api/map answers posts and free people');
  check(map.data.posts.length > 0, `there are post figures around Taylor (${map.data.posts.length})`);
  const sample = map.data.posts[0] || {};
  check(sample.author?.figure && typeof sample.topic === 'string' && 'spotsLeft' in sample, 'each post has its author figure, bubble words and spots left');
  check(!JSON.stringify(map.data).includes('@seed.test'), 'no emails on the map');
  const authors = await User.find({ _id: { $in: map.data.posts.map((p) => p.author.id) } }).select('lat lng').lean();
  const byId = Object.fromEntries(authors.map((a) => [String(a._id), a]));
  const tooClose = map.data.posts.filter((p) => meters(p, byId[String(p.author.id)]) < 140);
  check(tooClose.length === 0, 'no post stands at its author’s own stored location');
  const onlineIds = (await Post.find({ mode: 'online' }).select('_id').lean()).map((p) => String(p._id));
  check(!map.data.posts.some((p) => onlineIds.includes(String(p.id))), 'online posts are not on the map');
  check((await call('GET', '/api/map')).status === 401, 'the map needs a login');

  // --- Wherever you look: the area on screen, anywhere in the world ---
  const la = { lat: 34.0522, lng: -118.2437 };
  const laBox = `${la.lng - 0.5},${la.lat - 0.5},${la.lng + 0.5},${la.lat + 0.5}`;
  const laMap = await call('GET', `/api/map?bbox=${laBox}`, taylor.token);
  check(laMap.status === 200 && laMap.data.posts.length >= 1, `looking at Los Angeles shows its posts (${laMap.data.posts?.length})`);
  check(laMap.data.posts.every((p) => meters(p, la) < 80000), 'and only posts in that area');
  check(!map.data.posts.some((p) => laMap.data.posts.some((q) => q.id === p.id)), 'the first view (around my city) does not include Los Angeles');
  const world = await call('GET', '/api/map?bbox=-180,-85,180,85', taylor.token);
  const worldCities = new Set(world.data.posts.map((p) => `${Math.round(p.lat)},${Math.round(p.lng)}`));
  check(world.data.posts.length > map.data.posts.length && worldCities.size >= 4, `zoomed out to the world: posts from many places (${worldCities.size})`);
  const across = await call('GET', '/api/map?bbox=170,-50,-170,-30', taylor.token);
  check(across.status === 200, 'an area across the date line works');
  check((await call('GET', '/api/map?bbox=1,2,3', taylor.token)).status === 400, 'a broken area is rejected');
  check((await call('GET', '/api/map?bbox=0,50,10,40', taylor.token)).status === 400, 'an upside-down area is rejected');
  check(world.data.posts.length <= 500, 'at most 500 posts at once');

  // --- A new post with "Where I am now" ---
  const spot = { lat: 38.758, lng: -93.74 };
  const made = await call('POST', '/api/posts', taylor.token, { category: 'Outdoors', text: `${STAMP} frisbee`, mode: 'in-person', here: spot });
  check(made.status === 201, 'a post can be made with "Where I am now"');
  const saved = await Post.findById(made.data.id).lean();
  const moved = saved?.location ? meters(spot, saved.location) : -1;
  check(moved >= 148 && moved <= 302, `its saved spot is moved 150-300 m (${Math.round(moved)} m)`);
  // Bubble words: written later by the AI job, the post's own words if the AI fails
  const ai = require('../utils/ai');
  const { writeBubbles } = require('../utils/aiRetry');
  const realAsk = ai.askJSON;
  ai.askJSON = async () => ({ data: { bubble: 'frisbee in the park' }, model: 'test' });
  await writeBubbles({ _id: saved._id });
  check((await Post.findById(saved._id).lean()).bubbleTopic === 'frisbee in the park', 'the AI writes the bubble words after posting');
  ai.askJSON = async () => {
    throw new Error('busy');
  };
  await Post.updateOne({ _id: saved._id }, { bubbleTopic: '' });
  await writeBubbles({ _id: saved._id });
  check((await Post.findById(saved._id).lean()).bubbleTopic === places.topicFromText(saved), 'if the AI fails, the bubble uses the post’s first words');
  ai.askJSON = realAsk;
  const online = await call('POST', '/api/posts', taylor.token, { category: 'Tech', text: `${STAMP} online`, mode: 'online' });
  check(!(await Post.findById(online.data.id).lean())?.location, 'online posts get no spot');

  // --- I'm free right now ---
  check((await call('POST', '/api/map/free', jordan.token, { activity: 'napping', hours: 2 })).status === 400, 'an unknown activity is rejected');
  check((await call('POST', '/api/map/free', jordan.token, { activity: 'coffee', hours: 5 })).status === 400, 'more than 4 hours is rejected');
  check((await call('POST', '/api/map/free', jordan.token, { activity: 'coffee', hours: 0 })).status === 400, 'less than 1 hour is rejected');
  const at = { lat: 38.7601, lng: -93.7402 };
  const free = await call('POST', '/api/map/free', jordan.token, { activity: 'coffee', hours: 2, ...at });
  check(free.status === 201 && new Date(free.data.until) - Date.now() > 1.9 * 3600e3, "Jordan is free for coffee for 2 hours");
  const mineMap = await call('GET', '/api/map', jordan.token);
  check(mineMap.data.mine?.activity === 'coffee', 'Jordan sees their own free status');
  const seen = (await call('GET', '/api/map', taylor.token)).data.free.find((f) => f.userId === jordan.id);
  check(Boolean(seen) && seen.activity === 'coffee', 'Taylor sees Jordan free for coffee');
  check(seen && meters(seen, at) >= 148 && meters(seen, at) <= 252, `Jordan's figure is ~200 m from where they are (${seen ? Math.round(meters(seen, at)) : '?'} m)`);
  check(seen && !('email' in seen) && !('user' in seen), 'only name, figure and the moved spot are shared');

  // Blocked people never see each other
  await call('POST', `/api/blocks/${jordan.id}`, taylor.token);
  const blockedView = await call('GET', '/api/map', taylor.token);
  check(!blockedView.data.free.some((f) => f.userId === jordan.id) && !blockedView.data.posts.some((p) => String(p.author.id) === jordan.id), 'after blocking, Taylor sees none of Jordan');
  const blockedWorld = await call('GET', '/api/map?bbox=-180,-85,180,85', taylor.token);
  check(!blockedWorld.data.posts.some((p) => String(p.author.id) === jordan.id), 'not even when looking at the whole world');
  const otherWay = await call('GET', '/api/map', jordan.token);
  check(!otherWay.data.posts.some((p) => String(p.author.id) === taylor.id), 'and Jordan sees none of Taylor');
  await call('DELETE', `/api/blocks/${jordan.id}`, taylor.token);

  // Time's up: gone at once (Mongo also deletes the row)
  await FreeNow.updateOne({ user: jordan.id }, { until: new Date(Date.now() - 1000) });
  check(!(await call('GET', '/api/map', taylor.token)).data.free.some((f) => f.userId === jordan.id), 'an expired "I’m free" disappears');
  await call('POST', '/api/map/free', jordan.token, { activity: 'study', hours: 1 });
  check((await call('DELETE', '/api/map/free', jordan.token)).status === 200, 'Jordan can turn it off');
  check(!(await call('GET', '/api/map', taylor.token)).data.free.some((f) => f.userId === jordan.id), 'turned off: gone from the map');
  const indexes = await FreeNow.collection.indexes();
  check(indexes.some((i) => i.expireAfterSeconds === 0 && i.key.until === 1), 'expired rows are deleted automatically (TTL index)');

  // --- 150 more posts: still quick ---
  const jordanUser = await User.findById(jordan.id).select('lat lng').lean();
  const many = Array.from({ length: 150 }, (_, i) => ({
    author: jordan.id,
    category: 'Outdoors',
    text: `${STAMP} load ${i}`,
    mode: 'in-person',
    location: places.offsetPoint(jordanUser, 100, 3000),
  }));
  await Post.insertMany(many);
  const t0 = Date.now();
  const big = await call('GET', '/api/map', taylor.token);
  const ms = Date.now() - t0;
  check(big.data.posts.length >= 150, `the map handles 150+ posts (${big.data.posts.length})`);
  check(ms < 2000, `and answers quickly (${ms} ms)`);

  // --- The page ---
  const living = read('components/LivingMap.jsx');
  check(/from 'maplibre-gl'/.test(living) && /MAP_PITCH/.test(living) && /export const MAP_PITCH = 55/.test(read('utils/mapStyle.js')), 'MapLibre with a 55° tilt');
  check(/fill-extrusion/.test(read('utils/mapStyle.js')) && /render_height/.test(read('utils/mapStyle.js')), '3D buildings');
  check(/flyTo\(/.test(living) && /prefers-reduced-motion/.test(living), 'smooth fly-in (skipped for reduced motion)');
  check(/cluster: true/.test(living) && /getClusterLeaves/.test(living), 'crowded areas cluster into a group of figures with a number');
  check(/lm-pop/.test(read('components/LivingMap.css')) && /lm-bounce/.test(read('components/LivingMap.css')), 'bubbles pop in and figures idle-bounce');
  check(/<InterestedButton/.test(living) && /VerifiedBadge/.test(living) && /spots? left|spot\$\{/.test(living), 'the card has when, spots left, verified badge and I’m interested');
  check(/import\('\.\/NearbyMap'\)/.test(living), 'falls back to the Leaflet map without WebGL');
  check(/on\('moveend'/.test(living) && /bbox: area/.test(living), 'moving the map loads what is on screen');
  check(/const pitchFor = /.test(living) && /setMaxPitch/.test(living), 'zooming out flattens the tilt');
  check(/sky: \{/.test(read('utils/mapStyle.js')), 'a soft sky instead of a hard horizon line');
  check(/<LivingMap/.test(read('pages/Home.jsx')), 'Home shows the 3D map');
  check(/Where I am now/.test(read('pages/Feed.jsx')), 'the post form can place an in-person post where you are');

  // Clean up
  await Post.deleteMany({ text: { $regex: `^${STAMP}` } });
  await FreeNow.deleteMany({ user: jordan.id });
  await mongoose.disconnect();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch(async (err) => {
  console.error(err);
  await Post.deleteMany({ text: { $regex: `^${STAMP}` } }).catch(() => {});
  process.exit(1);
});
