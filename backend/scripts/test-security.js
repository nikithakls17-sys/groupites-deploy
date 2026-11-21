// Task: Security headers + secrets check. Run with the backend running:
//   node scripts/test-security.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { scanCurrent } = require('./scan-secrets');

const API = process.env.API || 'http://localhost:5000';
const ROOT = path.join(__dirname, '..', '..');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

const filesIn = (dir, skip = /node_modules|\.git$|dist/) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (skip.test(full)) return [];
    return e.isDirectory() ? filesIn(full, skip) : /\.(js|jsx)$/.test(e.name) ? [full] : [];
  });

// Every environment variable name the code reads
const varsUsed = (dir, rx) =>
  new Set(filesIn(dir).flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(rx)].map((m) => m[1])));
const varsListed = (file) =>
  new Set(fs.readFileSync(file, 'utf8').split('\n').map((l) => l.match(/^([A-Z0-9_]+)=/)?.[1]).filter(Boolean));

(async () => {
  for (const [label, url] of [['GET /', '/'], ['an API error (401)', '/api/users/me']]) {
    const res = await fetch(`${API}${url}`);
    const h = res.headers;
    check(h.get('x-content-type-options') === 'nosniff', `${label}: X-Content-Type-Options: nosniff`);
    check(/max-age=\d+/.test(h.get('strict-transport-security') || ''), `${label}: Strict-Transport-Security`);
    check(/frame-ancestors 'none'|frame-ancestors 'self'/.test(h.get('content-security-policy') || '') || h.get('x-frame-options') === 'SAMEORIGIN', `${label}: can't be framed (clickjacking)`);
    check(h.get('referrer-policy') === 'no-referrer', `${label}: Referrer-Policy`);
    check(!h.has('x-powered-by'), `${label}: no X-Powered-By header`);
  }

  // .env files are ignored by git and not tracked
  const ignored = (f) => {
    try {
      execFileSync('git', ['check-ignore', '-q', f], { cwd: ROOT });
      return true;
    } catch {
      return false;
    }
  };
  check(ignored('backend/.env') && ignored('frontend/.env') && ignored('backend/.env.local'), '.env files are gitignored');
  check(!ignored('backend/.env.example') && !ignored('frontend/.env.example'), '.env.example files are not ignored');
  const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n');
  check(!tracked.some((f) => /(^|\/)\.env$/.test(f)), 'no .env file is committed');

  // .env.example lists every variable the code reads
  const backendMissing = [...varsUsed(path.join(ROOT, 'backend'), /process\.env\.([A-Z0-9_]+)/g)].filter(
    // RENDER and the CODESPACE ones are set by Render / GitHub Codespaces themselves
    (v) =>
      !varsListed(path.join(ROOT, 'backend', '.env.example')).has(v) &&
      !['RENDER', 'CODESPACE_NAME', 'GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN'].includes(v)
  );
  check(backendMissing.length === 0, `backend/.env.example lists every variable${backendMissing.length ? ` (missing: ${backendMissing.join(', ')})` : ''}`);
  const frontendMissing = [...varsUsed(path.join(ROOT, 'frontend', 'src'), /import\.meta\.env\.(VITE_[A-Z0-9_]+)/g)].filter(
    (v) => !varsListed(path.join(ROOT, 'frontend', '.env.example')).has(v)
  );
  check(frontendMissing.length === 0, `frontend/.env.example lists every variable${frontendMissing.length ? ` (missing: ${frontendMissing.join(', ')})` : ''}`);

  const secrets = scanCurrent();
  check(secrets.length === 0, `no keys, JWT secrets or database passwords in tracked files${secrets.length ? ` (${secrets.map((s) => s.file).join(', ')})` : ''}`);

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
