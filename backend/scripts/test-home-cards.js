// Home = full-screen map only; "My posts" lives on the Cards page. Run with the backend running:
//   node scripts/test-home-cards.js
const fs = require('node:fs');
const path = require('node:path');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  const home = read('pages/Home.jsx');
  check(/<LivingMap/.test(home), 'Home (logged in) shows the map full screen');
  check(!/MyPosts|Welcome back/.test(home), 'Home no longer has My Posts or the greeting');
  check(/h-\[calc\(100dvh-7\.5rem\)\] sm:h-dvh/.test(home), 'the map fills the screen height (between the phone top bar and tab bar)');

  const map = read('components/NearbyMap.jsx');
  check(/scrollWheelZoom: fullScreen/.test(map) && /position: 'bottomright'/.test(map), 'full-screen map zooms with the wheel, zoom buttons bottom-right');
  check(/aria-label="Cities on the map"/.test(map) && /aria-label="Show posts from one card"/.test(map), 'card filters and city buttons are still there');

  const findTabs = read('components/FindTabs.jsx');
  const nav = read('components/SideNav.jsx');
  check(/\['myposts', 'My posts'\]/.test(findTabs) && /\['myposts', 'My posts'\]/.test(nav) && /'cards', 'myposts', 'university'\]\.includes\(shownPage\) && <FindTabs/.test(read('App.jsx')), 'My posts is a Find option: in the toggle and under Find in the side menu');
  const myPostsFile = read('components/MyPosts.jsx');
  check(!/New post/.test(myPostsFile) && /Find › Cards/.test(myPostsFile) && /Go to Cards/.test(myPostsFile), 'My posts only lists posts; with none it points to Find › Cards');
  check(/\['cards', 'myposts'\]\.includes\(postPageFrom\) \? 'Back to my posts'/.test(read('App.jsx')), 'Back from a post returns to My posts');
  const myPosts = read('components/MyPosts.jsx');
  check(/Waiting for review/.test(myPosts) && /Not approved/.test(myPosts) && /Closed/.test(myPosts), 'My posts shows Closed / Waiting for review / Not approved labels');

  // The list's data: my posts from every card, with their status
  const login = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'user13@seed.test', password: 'Password123' }),
  }).then((r) => r.json());
  const mine = await fetch(`${API}/api/posts/mine`, { headers: { Authorization: `Bearer ${login.token}` } }).then((r) => r.json());
  const cardsSeen = new Set((mine.posts || []).map((p) => p.category));
  check((mine.posts || []).length > 0 && cardsSeen.size > 1, `My posts lists posts from more than one card (${cardsSeen.size} cards)`);
  check((mine.posts || []).every((p) => ['live', 'pending', 'rejected'].includes(p.status)), 'every post says its status');

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  // exitCode, not process.exit(): exiting while a request is still closing crashes Node on Windows
  process.exitCode = failed ? 1 : 0;
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
