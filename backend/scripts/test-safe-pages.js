// A crash never leaves a blank page, and empty or missing data can't crash Cards, posts, people
// or the map. No backend needed (checks the frontend code):
//   node scripts/test-safe-pages.js
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const SRC = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  const safe = await import(pathToFileURL(path.join(SRC, 'utils', 'safeData.js')).href);
  // An HTML page instead of JSON (wrong VITE_API_URL), nothing at all, or half-filled answers
  for (const bad of ['<!doctype html>', null, undefined, 42, {}]) {
    const map = safe.safeMap(bad);
    const near = safe.safeNearby(bad);
    check(Array.isArray(map.posts) && Array.isArray(map.free) && Array.isArray(map.campus) && Array.isArray(near.places) && safe.safePosts(bad).length === 0, `an unexpected answer (${JSON.stringify(bad) ?? 'undefined'}) gives empty lists, not a crash`);
  }
  const post = safe.safePost({ id: '1', author: null });
  check(post.author.name === 'Unnamed user' && Array.isArray(post.tags) && post.text === '', 'a post whose author is gone still shows');
  const map = safe.safeMap({ posts: [{ id: 'a', lat: null, lng: null, author: {} }, { id: 'b', lat: 38.7, lng: -93.7 }], free: [{ lat: 1 }] });
  check(map.posts.length === 1 && map.posts[0].id === 'b' && map.free.length === 0, 'the map skips anything without a location instead of crashing');
  const person = safe.safePerson({ name: '' });
  check(person.name === 'Unnamed user' && Array.isArray(person.interests) && Array.isArray(person.skills), 'a person with no skills or name still shows');

  const app = read('App.jsx');
  const main = read('main.jsx');
  const boundary = read('components/ErrorBoundary.jsx');
  check(/<ErrorBoundary resetKey=\{shownPage\}>\{renderPage\(\)\}<\/ErrorBoundary>/.test(app) && /<ErrorBoundary>/.test(main), 'a crash shows a message instead of a blank page (around each page and the whole app)');
  check(/dynamically imported module/.test(boundary) && /location\.reload\(\)/.test(boundary) && /sessionStorage/.test(boundary), 'after a new version is published, an open tab reloads once instead of going blank');
  check(/safeMap\(res\.data\)/.test(read('components/LivingMap.jsx')) && /safeNearby\(res\.data\)/.test(read('components/NearbyMap.jsx')), 'both maps use the safe defaults');
  check(/safePosts\(res\.data\?\.posts\)/.test(read('pages/Feed.jsx')) && /safePost\(res\.data\)/.test(read('pages/PostPage.jsx')) && /safePerson\(res\.data\)/.test(read('pages/UserProfile.jsx')), 'the feed, the post page and profiles use the safe defaults');
  const cards = read('pages/Cards.jsx');
  check(/list\(res\.data\?\.cards\)/.test(cards) && /No posts yet/.test(cards), 'Cards: safe defaults and a "No posts yet" message on an empty site');
  const yaml = fs.readFileSync(path.join(__dirname, '..', '..', 'render.yaml'), 'utf8');
  check(/type: rewrite\s+source: \/\*\s+destination: \/index\.html/.test(yaml), 'render.yaml sends every link (like /cards) to the app');

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
