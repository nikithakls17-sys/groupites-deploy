// Skills & Interests page redesign. Run with the backend running:
//   node scripts/test-interests-page.js
// Checks the page keeps "yours" and "options" clearly apart and shows one card at a time,
// and that the data it needs still comes back.
const fs = require('node:fs');
const path = require('node:path');

const API = process.env.API || 'http://localhost:5000';
const page = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'pages', 'Interests.jsx'), 'utf8');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  check(/aria-labelledby="mine-heading"/.test(page) && /lg:sticky/.test(page), 'your skills & interests sit in their own panel, kept in view on wide screens');
  check(/rounded-full bg-primary py-1 pl-3 pr-1/.test(page), 'yours are solid chips with a remove button');
  check(/border-dashed border-line/.test(page) && /hover:border-primary/.test(page), 'options are outlined "+" chips; ones you have are ticked and greyed');
  check(/<CardPicker/.test(page) && /groups=\{\[browsing\]\}/.test(page), 'options show one card at a time (no long scroll)');
  check(/Search every card/.test(page) && /groups=\{shownGroups\}/.test(page), 'search still looks across every card');
  check(/Add your own/.test(page) && /onSubmit=\{submitTyped\}/.test(page), '"Add your own" (checked by the AI) is still there');

  const login = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'user13@seed.test', password: 'Password123' }),
  }).then((r) => r.json());
  const h = { Authorization: `Bearer ${login.token}` };
  const [mine, groups] = await Promise.all([
    fetch(`${API}/api/tags/mine`, { headers: h }).then((r) => r.json()),
    fetch(`${API}/api/tags`, { headers: h }).then((r) => r.json()),
  ]);
  check(Array.isArray(mine) && mine.length > 0, 'your skills & interests load');
  check(Array.isArray(groups) && groups.length > 1 && groups.every((g) => Array.isArray(g.tags)), 'the options load, grouped by card');

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exitCode = failed ? 1 : 0; // not process.exit(): avoids a Node crash on Windows
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exitCode = 1;
});
