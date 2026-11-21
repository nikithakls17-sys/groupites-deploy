// Task: Search upgrade + "Surprise Me". Run with the backend running (and npm run seed):
//   node scripts/test-search.js
// Viewer: user13 (Taylor, Warrensburg, verified). Test posts are created and removed again.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const User = require('../models/User');
const Post = require('../models/Post');
const Tag = require('../models/Tag');

const API = process.env.API || 'http://localhost:5000';
const PASSWORD = 'Password123';
const DAY = 24 * 60 * 60 * 1000;
const MARK = `zqsearch${Date.now()}`; // a word only the test posts contain

async function call(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (n) => (await call('POST', '/api/auth/login', null, { email: `user${n}@seed.test`, password: PASSWORD })).data.token;
const search = (token, params) => call('GET', `/api/search?${new URLSearchParams(params)}`, token);
const ids = (r) => (r.data.posts || []).map((p) => String(p.id));

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const created = [];
  const extraUsers = [];
  try {
    const t13 = await login(13);
    const [taylor, jordan, avery] = await Promise.all(
      ['user13', 'user14', 'user15'].map((u) => User.findOne({ email: `${u}@seed.test` }).lean())
    );
    const make = async (fields) => {
      const p = await Post.create({ category: 'Outdoors', mode: 'in-person', ...fields, text: `${MARK} ${fields.text}` });
      created.push(p._id);
      return String(p._id);
    };
    // Jordan lives in Warrensburg (~1 mi from Taylor); Avery in Knob Noster (~10 mi)
    const soon = await make({ author: jordan._id, text: 'Hiking trip this weekend', eventDate: new Date(Date.now() + 3 * DAY), peopleNeededMin: 3, peopleNeededMax: 5 });
    const later = await make({ author: jordan._id, text: 'Camping next month', eventDate: new Date(Date.now() + 20 * DAY), peopleNeededMin: 8 });
    const undated = await make({ author: jordan._id, text: 'Anyone up for a walk sometime' });
    const farther = await make({ author: avery._id, text: 'Photo walk at the lake', eventDate: new Date(Date.now() + 4 * DAY), peopleNeededMax: 4 });
    const online = await make({ author: avery._id, mode: 'online', text: 'Online board games night', eventDate: new Date(Date.now() + 2 * DAY) });

    // --- Search by person and by activity ---
    const byName = await search(t13, { q: 'Jordan Ellis', type: 'people' });
    check((byName.data.people || []).some((p) => String(p.id) === String(jordan._id)), 'search by a person’s name finds them');
    const byActivity = await search(t13, { q: `${MARK} hiking`, type: 'posts' });
    check(ids(byActivity).includes(soon) && ids(byActivity).length === 1, 'search by an activity finds the post');

    // --- Date range ---
    const week = await search(t13, { q: MARK, type: 'posts', from: new Date().toISOString(), to: new Date(Date.now() + 7 * DAY).toISOString() });
    check(ids(week).includes(soon) && ids(week).includes(farther) && !ids(week).includes(later), 'date range: only posts happening in the range');
    check(!ids(week).includes(undated), 'date range: posts without a date are left out');
    check(week.data.posts.find((p) => String(p.id) === soon)?.eventDate, 'results include the post’s date');

    // --- People needed ---
    const four = await search(t13, { q: MARK, type: 'posts', people: '4' });
    check(ids(four).includes(soon) && ids(four).includes(farther) && !ids(four).includes(later), 'people needed 4: matches 3-5 and "up to 4", not "8+"');
    const eight = await search(t13, { q: MARK, type: 'posts', people: '8' });
    check(ids(eight).includes(later) && !ids(eight).includes(soon), 'people needed 8: matches "8"');

    // --- Distance (5 / 10 / 25 / 50 miles) ---
    const five = await search(t13, { q: MARK, type: 'posts', distance: '5' });
    check(ids(five).includes(soon) && !ids(five).includes(farther), '5 miles: nearby post in, 10-mile post out');
    check(ids(five).includes(online), 'online posts pass any distance filter');
    const quarter = await search(t13, { q: MARK, type: 'posts', distance: '25' });
    check(ids(quarter).includes(farther), '25 miles: the 10-mile post is in');

    // --- Filters work together ---
    const combined = await search(t13, { q: `${MARK} walk`, type: 'posts', distance: '5', from: new Date().toISOString(), to: new Date(Date.now() + 7 * DAY).toISOString() });
    check(ids(combined).length === 0, 'text + date + distance together: the only "walk" posts are undated or too far');
    const combined2 = await search(t13, { q: MARK, type: 'posts', distance: '25', people: '4', to: new Date(Date.now() + 7 * DAY).toISOString() });
    check(ids(combined2).sort().join() === [soon, farther].sort().join(), 'distance + people + date together give exactly the right posts');

    // --- Clearing filters shows everything ---
    const all = await search(t13, {});
    check(all.status === 200 && all.data.posts.length > 0 && all.data.people.length > 0, 'no text and no filters shows all results');

    // --- Bad input ---
    check((await search(t13, { from: 'yesterday' })).status === 400, 'a bad date is refused');
    check((await search(t13, { from: new Date(Date.now() + DAY).toISOString(), to: new Date().toISOString() })).status === 400, 'a start date after the end date is refused');
    check((await search(t13, { people: '0' })).status === 400, 'people needed 0 is refused');

    // --- Posts can carry a "When" ---
    const past = await call('POST', '/api/posts', t13, { category: 'Outdoors', text: `${MARK} past`, eventDate: new Date(Date.now() - DAY).toISOString() });
    check(past.status === 400 && /past/.test(past.data.message), 'a post date in the past is refused');
    const dated = await call('POST', '/api/posts', t13, { category: 'Outdoors', text: 'Ultimate frisbee on the quad Saturday afternoon, all levels welcome', eventDate: new Date(Date.now() + 5 * DAY).toISOString() });
    check(dated.status === 201 && dated.data.eventDate, 'a post can be created with a date');
    if (dated.data.id) {
      created.push(dated.data.id);
      const cleared = await call('PUT', `/api/posts/${dated.data.id}`, t13, { eventDate: '' });
      check(cleared.status === 200 && cleared.data.eventDate === null, 'editing can remove the date');
    }

    // --- Surprise Me ---
    // A post outside Taylor's cards that doesn't mention her tags, a closed one and a past one
    const myCards = new Set((await Tag.find({ label: { $in: taylor.interests } }).lean()).flatMap((t) => t.categories));
    const otherCard = Post.CATEGORIES.find((c) => !myCards.has(c));
    const unrelated = await make({ author: jordan._id, category: otherCard, text: 'Quarterly spreadsheet review' });
    const closed = await make({ author: jordan._id, text: 'Hiking (already full)', closed: true });
    const over = await make({ author: jordan._id, text: 'Hiking last week', eventDate: new Date(Date.now() - 3 * DAY) });
    const mine = await make({ author: taylor._id, text: 'My own hiking plan' });

    const seen = new Set();
    let allGood = true;
    for (let i = 0; i < 12; i += 1) {
      const r = await call('GET', '/api/search/surprise', t13);
      if (r.status !== 200 || r.data.posts.length > 5) allGood = false;
      r.data.posts.forEach((p) => {
        seen.add(String(p.id));
        if (!p.why) allGood = false;
      });
    }
    check(allGood, 'Surprise Me answers up to 5 posts, each saying why it was picked');
    check(seen.has(soon) || seen.has(undated), 'it picks open posts near me that match my skills & interests');
    check(![unrelated, closed, over, mine].some((id) => seen.has(id)), 'never closed, past, unrelated or my own posts');
    check(seen.size > 5, `the picks are random (saw ${seen.size} different posts over 12 tries)`);

    // Nothing matches: a friendly message
    const lonely = await User.create({
      email: `surprise-${Date.now()}@example.com`, password: 'x', name: 'Lonely Tester', interests: ['Underwater basket weaving zq'],
    });
    extraUsers.push(lonely._id);
    const noTags = await User.create({ email: `surprise2-${Date.now()}@example.com`, password: 'x', name: 'No Tags' });
    extraUsers.push(noTags._id);
    const sign = (u) => require('jsonwebtoken').sign({ id: u._id }, process.env.JWT_SECRET, { expiresIn: '5m' });
    const empty = await call('GET', '/api/search/surprise', sign(lonely));
    check(empty.status === 200 && empty.data.posts.length === 0 && /Nothing matches/.test(empty.data.message), 'nothing matching shows a friendly message');
    const none = await call('GET', '/api/search/surprise', sign(noTags));
    check(none.data.code === 'NO_TAGS' && /skills & interests/.test(none.data.message), 'no skills yet: asks them to add some');
  } finally {
    await Post.deleteMany({ _id: { $in: created } });
    await User.deleteMany({ _id: { $in: extraUsers } });
    await mongoose.disconnect();
  }

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
