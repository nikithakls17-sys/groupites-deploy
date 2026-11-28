// About / How it works: open to everyone, linked from Me, sign-up, the logged-out home and its own
// menu item; pitch, 4 animated steps, the five tabs, safety tips, FAQ and the logo.
//   node scripts/test-about.js
const fs = require('node:fs');
const path = require('node:path');

const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

const about = read('pages/About.jsx');
const app = read('App.jsx');
check(/about: '\/about'/.test(app) && /case 'about'/.test(app), 'the page lives at /about');
check(!/PROTECTED_PAGES = \[[^\]]*'about'/.test(app), 'anyone can open it, logged in or not');
check(/<Logo size=\{72\}/.test(about), 'it shows the logo and a one-line pitch');
check((about.match(/title: '/g) || []).length === 4 && /Make your character/.test(about) && /Explore around you/.test(about) && /Join or post/.test(about) && /Meet safely/.test(about), '4 steps: character, explore, join or post, meet safely');
check(/about-step/.test(about) && /prefers-reduced-motion/.test(read('pages/About.css')), 'the steps animate (still with reduced motion)');
check(['Home', 'Find', 'Post', 'Chats', 'Me'].every((t) => about.includes(`name: '${t}'`)), 'what each of the five tabs does');
check(/Verified student/.test(about) && /public/.test(about) && /Block or report/.test(about), 'verification and safety tips');
check(/const FAQ = \[/.test(about) && /aria-expanded/.test(about), 'a short FAQ');
check(/onOpen\('about'\)/.test(read('pages/Me.jsx')), 'linked from Me');
check(/onShowAbout/.test(read('pages/SignUp.jsx')) && /How it works/.test(read('pages/SignUp.jsx')), 'from sign-up');
check((read('components/SideNav.jsx').match(/setPage\('about'\)/g) || []).length === 2 && /label: 'About'/.test(read('components/SideNav.jsx')), 'and as its own menu item (desktop side menu and phone top bar)');

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
