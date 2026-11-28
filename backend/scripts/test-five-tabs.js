// The 5-tab menu (Home, Find, Post, Chats, Me) and the pages folded into it. Run with the backend running:
//   node scripts/test-five-tabs.js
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

async function login(n) {
  const data = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `user${n}@seed.test`, password: 'Password123' }),
  }).then((r) => r.json());
  return data.token;
}
const get = (url, token) =>
  fetch(`${API}${url}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) }));

(async () => {
  // --- The menu ---
  const nav = read('components/SideNav.jsx');
  const labels = [...nav.matchAll(/key: '(\w+)',\s*label: '([^']+)'/g)].map((m) => m[2]);
  check(['Home', 'Find', 'Post', 'Chats', 'Me'].every((l, i) => labels[i] === l), `the menu is Home, Find, Post, Chats, Me (got ${labels.slice(0, 5).join(', ')})`);
  check(!/label: 'Matches'|label: 'Forums?'/.test(nav), 'Matches and forums are not in the menu');
  check(/fixed inset-x-0 bottom-0/.test(nav) && /sm:hidden/.test(nav), 'phones get a bottom tab bar');
  check(/hidden w-64 .*sm:flex/.test(nav), 'desktop keeps a side menu');
  check(/-mt-6 flex h-14 w-14/.test(nav), 'Post is the big center button on phones');
  check(/badge: 'messages'/.test(nav), 'Chats carries the unread badge');

  // --- No page is left unreachable: every page App can show belongs to a tab ---
  const app = read('App.jsx');
  const pagePaths = app.match(/const PAGE_PATHS = \{([\s\S]*?)\};/)[1];
  const pages = [...pagePaths.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]).filter((p) => !['login', 'signup'].includes(p));
  const tabPages = new Set([...nav.matchAll(/pages: \[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1])));
  // About has its own menu item under the tabs (with Feedback)
  const ownItem = (p) => p === 'about' && /setPage\('about'\)/.test(nav);
  const orphans = pages.filter((p) => !tabPages.has(p) && !ownItem(p));
  check(orphans.length === 0, `every page belongs to a tab or its own menu item${orphans.length ? ` (missing: ${orphans.join(', ')})` : ''}`);

  const me = read('pages/Me.jsx');
  for (const p of ['profile', 'interests', 'myposts', 'notifications', 'settings', 'connections']) {
    check(new RegExp(`page: '${p}'`).test(me), `Me links to ${p}`);
  }
  check(/onOpen\('admin'\)/.test(me) && /Log out/.test(me), 'Me has Admin (for admins) and Log out');
  check(/<FindTabs/.test(app) && ['find', 'Search', 'cards', 'Cards', 'myposts', 'My posts', 'university', 'University'].every((w) => read('components/FindTabs.jsx').includes(`'${w}'`)), 'Find switches between Search, Cards, My posts and University');
  check(/Surprise/.test(read('pages/Find.jsx')) && /UniversityFeed/.test(read('pages/Find.jsx')), 'Find still has Surprise me and the university feed');
  check(/export function Composer/.test(read('pages/Feed.jsx')) && /<Composer/.test(read('pages/NewPost.jsx')), 'the Post tab uses the normal post form');
  check(/aria-label="Open or archived posts"/.test(read('components/MyPosts.jsx')), 'My posts has Open / Archive');

  // --- Chats: group chats list ---
  const msgs = read('pages/Messages.jsx');
  check(/Group chats/.test(msgs) && /Direct messages/.test(msgs), 'Chats shows group chats and direct messages');

  const taylor = await login(13);
  const groups = await get('/api/messages/groups', taylor);
  check(groups.status === 200 && Array.isArray(groups.data), 'GET /api/messages/groups answers a list');
  const g = groups.data?.[0] || {};
  check(groups.data?.length >= 3, `Taylor is in the seeded group chats (${groups.data?.length})`);
  check(typeof g.title === 'string' && 'unread' in g && 'lastMessage' in g && g.postId, 'each group chat has a title, last message and unread count');
  const times = (groups.data || []).map((x) => new Date(x.lastCreatedAt).getTime());
  check(times.every((t, i) => i === 0 || times[i - 1] >= t), 'group chats are latest activity first');
  check((await get('/api/messages/groups')).status === 401, 'group chats need a login');
  // Noah (user8) never posted or pressed Interested on a seeded post: no group chats
  const sam = await get('/api/messages/groups', await login(8));
  check(sam.status === 200 && sam.data.length === 0, 'someone in no chats gets an empty list');

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
