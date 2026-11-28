// The Groupites logo ("The lineup": three stick friends and a dotted gold open spot), the
// "Building the name" loading screen, and where they're used. Run with the backend running:
//   node scripts/test-brand.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');

const API = process.env.API || 'http://localhost:5000';
const ROOT = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  const logo = read('frontend/src/components/Logo.jsx');
  const css = read('frontend/src/components/Logo.css');
  check(/export function LogoMark/.test(logo) && /export function LogoIcon/.test(logo) && /export default function Logo/.test(logo), 'full logo, figures only and a small icon');
  check(/--logo-gold/.test(logo) && /strokeDasharray/.test(logo), 'the dotted gold figure: there’s a spot for you');
  check(/#d64545/.test(css) && /#3c9a5f/.test(css) && /#2a5296/.test(css), 'the friends wear the character colours');
  check(/data-mode='dark'/.test(css) && /gp-on-color/.test(css), 'lighter colours in dark mode and on the coloured menu');
  const splashCss = read('frontend/src/components/Splash.css');
  check(/\.gp-splash-mark \{[^}]*background: var\(--surface/.test(splashCss) && /\.gp-splash-word \{[^}]*color: var\(--text/.test(splashCss), 'the loading screen’s logo sits on a card and the name uses the theme’s text colour, so it shows in every theme');
  check(/gp-bounce/.test(css) && /gp-wave/.test(css) && /prefers-reduced-motion/.test(css), 'they bounce and wave like the map figures, still for reduced motion');

  // Used everywhere
  check(/<Logo onColor/.test(read('frontend/src/components/SideNav.jsx')), 'menu (phone top bar and desktop side menu)');
  check(/<Logo /.test(read('frontend/src/pages/Login.jsx')) && /<Logo /.test(read('frontend/src/pages/SignUp.jsx')), 'sign-in and sign-up');
  const html = read('frontend/index.html');
  check(/<title>Groupites<\/title>/.test(html), 'browser tab title');
  const fav = read('frontend/public/favicon.svg');
  check(/stroke-dasharray/.test(fav) && !/<rect/.test(fav) && /prefers-color-scheme: dark/.test(fav), 'favicon is the dotted "empty spot" alone, on transparent, readable on light and dark tab bars');
  check(fs.existsSync(path.join(ROOT, 'frontend/public/logo-email.png')), 'a PNG logo for emails (Gmail hides SVG)');
  const email = require('../utils/email');
  const before = process.env.CLIENT_ORIGINS;
  process.env.CLIENT_ORIGINS = 'https://groupites.example.com';
  const framed = email.brandHtml('<p>hi</p>');
  process.env.CLIENT_ORIGINS = before;
  check(framed.includes('https://groupites.example.com/logo-email.png') && framed.includes('Groupites'), 'emails have the logo on top');

  // Loading screen
  const splash = read('frontend/src/components/Splash.jsx');
  check(/Waking up the group/.test(splash) && /Finding people near you/.test(splash) && /Saving you a spot/.test(splash), 'rotating lines');
  check(/10000/.test(splash) && /free server is waking up/.test(splash), 'after 10 s it explains the free server');
  check(/prefers-reduced-motion/.test(read('frontend/src/components/Splash.css')), 'still version for reduced motion');
  const app = read('frontend/src/App.jsx');
  check(/\/api\/health/.test(app) && /<Splash/.test(app), 'shown on first load until the server answers');
  check(/next === 'home'[^\n]*showSplash/.test(app), 'and for a moment when opening Home');
  const health = await fetch(`${API}/api/health`);
  check(health.status === 200 && (await health.json()).ok === true, '/api/health answers once the database is connected');

  // Map: People and Campus events can be turned off
  const map = read('frontend/src/components/LivingMap.jsx');
  check(/toggleShow\('people'\)/.test(map) && /toggleShow\('campus'\)/.test(map) && /role="switch"/.test(map), 'the map has People and Campus events switches');
  check(/show\.people \?/.test(map) && /show\.campus \?/.test(map), 'switching one off hides those pins');

  // Find: the search box comes first
  const find = read('frontend/src/pages/Find.jsx');
  const page = find.slice(find.indexOf('export default function Find'));
  check(page.indexOf('id="find-search"') > 0 && page.indexOf('id="find-search"') < page.indexOf('Fun things to do right now') && page.indexOf('id="find-search"') < page.indexOf('<UniversityFeed'), 'Find starts with the search bar');

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exitCode = failed ? 1 : 0; // let Node close the fetch socket itself (exiting mid-close crashes on Windows)
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
