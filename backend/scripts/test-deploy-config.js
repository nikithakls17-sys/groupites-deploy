// Task: Deploy on Render. Run with the backend running:
//   node scripts/test-deploy-config.js
// Checks render.yaml (rewrite rule, no secrets in it), that the frontend reads the API address
// from VITE_API_URL instead of localhost, and that only allowed websites reach the API and chat.
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const { io } = require('socket.io-client');

const API = process.env.API || 'http://localhost:5000';
const ROOT = path.join(__dirname, '..', '..');
const ALLOWED = (process.env.CLIENT_ORIGINS || 'http://localhost:5173').split(',')[0].trim();
const EVIL = 'https://not-groupites.example.com';
const SECRETS = [
  'MONGO_URI', 'JWT_SECRET', 'GEMINI_API_KEY', 'BREVO_API_KEY',
  'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET',
];

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// Every file under a folder
const filesIn = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesIn(path.join(dir, e.name)) : [path.join(dir, e.name)]
  );

// Connects a socket the way a browser on `origin` would -> 'connected' | error message
function trySocket(origin, token) {
  return new Promise((resolve) => {
    const socket = io(API, {
      auth: { token },
      reconnection: false,
      transports: ['websocket'],
      extraHeaders: { Origin: origin },
      timeout: 5000,
    });
    socket.on('connect', () => { socket.close(); resolve('connected'); });
    socket.on('connect_error', (err) => { socket.close(); resolve(err.message); });
  });
}

(async () => {
  // render.yaml
  const yaml = read('render.yaml');
  check(/runtime: node[\s\S]*plan: free/.test(yaml) && /runtime: static/.test(yaml), 'render.yaml has a free Web Service and a Static Site');
  check((yaml.match(/branch: niki/g) || []).length === 2 && (yaml.match(/autoDeployTrigger: commit/g) || []).length === 2, 'both deploy automatically from niki');
  check(/type: rewrite\s+source: \/\*\s+destination: \/index\.html/.test(yaml), 'rewrite rule /* -> /index.html for React Router pages');
  const leaked = SECRETS.filter((key) => {
    const block = yaml.split(`key: ${key}`)[1]?.split('- key:')[0] || '';
    return !/sync: false|generateValue: true/.test(block) || /value:/.test(block);
  });
  check(leaked.length === 0, `secrets are set in Render, not in render.yaml${leaked.length ? ` (problem: ${leaked.join(', ')})` : ''}`);
  check(/key: VITE_API_URL/.test(yaml) && /key: CLIENT_ORIGINS/.test(yaml), 'VITE_API_URL and CLIENT_ORIGINS are Render settings');

  // Frontend uses VITE_API_URL
  const hardcoded = filesIn(path.join(ROOT, 'frontend', 'src')).filter((f) => /localhost|127\.0\.0\.1/.test(fs.readFileSync(f, 'utf8')));
  check(hardcoded.length === 0, `no localhost addresses in frontend/src${hardcoded.length ? ` (${hardcoded.map((f) => path.relative(ROOT, f)).join(', ')})` : ''}`);
  check(/import\.meta\.env\.VITE_API_URL/.test(read('frontend/src/utils/api.js')), 'frontend reads the API address from VITE_API_URL');
  check(/axios\.defaults\.baseURL = API_URL/.test(read('frontend/src/main.jsx')), 'API calls use that address');
  check(/io\(API_URL/.test(read('frontend/src/services/socket.js')), 'live chat connects to that address');

  // Every setting the backend reads is in render.yaml (or set by Render itself / optional)
  const codeIn = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? (['node_modules', 'scripts'].includes(e.name) ? [] : codeIn(path.join(dir, e.name))) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []
    );
  const backendFiles = codeIn(path.join(ROOT, 'backend'));
  const used = new Set(backendFiles.flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/process\.env\.([A-Z_]+)/g)].map((m) => m[1])));
  const notNeeded = ['PORT', 'RENDER', 'NODE_ENV', 'CALENDAR_DISCOVERY', 'CODESPACE_NAME', 'GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN', 'DO_INFERENCE_BASE_URL', 'DO_MODEL', 'DO_MODEL_ACCESS_KEY'];
  const missing = [...used].filter((k) => !notNeeded.includes(k) && !new RegExp(`key: ${k}\\b`).test(yaml));
  check(missing.length === 0, `render.yaml lists every setting the backend uses${missing.length ? ` (missing: ${missing.join(', ')})` : ''}`);

  // A brand-new database (fresh Atlas) sets itself up at start-up
  const server = read('backend/server.js');
  check(/ensureTags\(\)/.test(server), 'a new database gets the skills & interests list at start-up');
  check(/ensureDefaultUniversities\(\)/.test(server) && /campusEvents\.start\(\)/.test(server), 'and UCM’s calendar, imported a minute after start-up and then daily');
  check(/giveMissingFigures/.test(server), 'and every account gets a stick figure');
  check(/process\.env\.RENDER \|\| process\.env\.NODE_ENV === 'production'/.test(read('backend/routes/adminCalendars.js')), 'on Render, calendar feeds must be public addresses');
  check(/trust proxy/.test(server), 'behind Render’s proxy, visitors’ real IPs are used (feedback and login limits)');

  // The built site (when there is one) never points at a local API
  const dist = path.join(ROOT, 'frontend', 'dist', 'assets');
  if (fs.existsSync(dist)) {
    const bad = fs.readdirSync(dist).filter((f) => f.endsWith('.js') && /https?:\/\/(localhost|127\.0\.0\.1):5000/.test(fs.readFileSync(path.join(dist, f), 'utf8')));
    check(bad.length === 0, `the built site has no localhost API address${bad.length ? ` (${bad.join(', ')})` : ''}`);
  }
  check(/tiles\.openfreemap\.org/.test(read('frontend/src/utils/mapStyle.js')), 'the 3D map uses public map tiles (no key, works on any host)');

  // Only the allowed frontend may use the API
  const fromAllowed = await fetch(`${API}/api/auth/login`, { method: 'OPTIONS', headers: { Origin: ALLOWED, 'Access-Control-Request-Method': 'POST' } });
  check(fromAllowed.headers.get('access-control-allow-origin') === ALLOWED, `CORS allows the frontend (${ALLOWED})`);
  const fromEvil = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { Origin: EVIL, 'Content-Type': 'application/json' }, body: '{}' });
  check(fromEvil.status === 403, 'another website gets 403 from the API');

  // ...and the live chat
  const login = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'user1@seed.test', password: 'Password123' }),
  }).then((r) => r.json());
  check(Boolean(login.token), 'seeded user1 can log in');
  check((await trySocket(ALLOWED, login.token)) === 'connected', 'live chat connects from the frontend');
  check((await trySocket(EVIL, login.token)) !== 'connected', 'live chat refuses another website');

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
