// Looks for API keys, JWT secrets and database addresses in the whole git history (every branch)
// or, with --current, only in the files as they are now. Values are masked in the output.
//   node scripts/scan-secrets.js            full history
//   node scripts/scan-secrets.js --current  tracked files only
// Anything listed should be treated as leaked: change it at the provider, then update .env/Render.
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');

// [label, regex]. A match must look like a real value, not a placeholder.
const PATTERNS = [
  ['MongoDB address with password', /mongodb(?:\+srv)?:\/\/[^\s:@/'"]+:[^\s@'"]+@[^\s'"]+/],
  ['JWT secret', /JWT_SECRET\s*=\s*['"]?[^\s'"#]{6,}/],
  ['Google / Gemini API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['DigitalOcean / AI key', /(?:DO_MODEL_ACCESS_KEY|OPENAI_API_KEY|GEMINI_API_KEY)\s*=\s*['"]?[^\s'"#]{12,}/],
  ['Cloudinary secret', /(?:CLOUDINARY_API_SECRET\s*=\s*['"]?[^\s'"#]{10,}|cloudinary:\/\/\d+:[^@\s]+@)/],
  ['Brevo key', /xkeysib-[a-f0-9]{20,}/],
  ['Resend key', /\bre_[A-Za-z0-9]{20,}/],
  ['OpenAI-style key', /\bsk-[A-Za-z0-9_-]{20,}/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];
// Template values from .env.example and docs
const PLACEHOLDER = /USERNAME:PASSWORD|USER:PASS|your-|replace-with|example|xxxxx|<[^>]+>|\$\{/i;

const mask = (text) =>
  text
    .replace(/(\/\/[^:/@\s]{0,3})[^:/@\s]*:[^@\s]*@/, '$1***:***@')
    .replace(/(=\s*['"]?)(\S{4})\S+/, '$1$2****')
    .replace(/\b(xkeysib-|re_|sk-|AKIA)(\w{3})\w+/, '$1$2****');

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
}

// -> [{ commit, author, date, file, label, line }]
function scanHistory() {
  const out = git(['log', '--all', '-p', '--no-color', '--format=@@COMMIT %h|%an|%ad', '--date=short', '--', '.', ':!**/package-lock.json', ':!**/node_modules/**']);
  const found = [];
  let commit = null;
  let file = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('@@COMMIT ')) {
      const [h, an, ad] = line.slice(9).split('|');
      commit = { commit: h, author: an, date: ad };
    } else if (line.startsWith('+++ b/')) {
      file = line.slice(6);
    } else if (line.startsWith('+') && !line.startsWith('+++')) {
      for (const [label, rx] of PATTERNS) {
        const m = line.match(rx);
        if (m && !PLACEHOLDER.test(m[0])) found.push({ ...commit, file, label, line: mask(m[0]) });
      }
    }
  }
  return found;
}

function scanCurrent() {
  const files = git(['ls-files']).split('\n').filter((f) => f && !/package-lock\.json$/.test(f));
  const found = [];
  for (const file of files) {
    let text;
    try {
      text = require('node:fs').readFileSync(path.join(ROOT, file), 'utf8');
    } catch {
      continue;
    }
    for (const [label, rx] of PATTERNS) {
      const m = text.match(rx);
      if (m && !PLACEHOLDER.test(m[0])) found.push({ file, label, line: mask(m[0]) });
    }
  }
  return found;
}

if (require.main === module) {
  const current = process.argv.includes('--current');
  const found = current ? scanCurrent() : scanHistory();
  if (!found.length) {
    console.log(current ? 'No secrets in the tracked files.' : 'No secrets found in the git history.');
    process.exit(0);
  }
  console.log(`Found ${found.length} possible secret(s):\n`);
  for (const f of found) {
    console.log(`${f.commit ? `${f.commit} ${f.date} ${f.author}  ` : ''}${f.file}\n  ${f.label}: ${f.line}`);
  }
  console.log('\nChange each of these at its provider, then update backend/.env and Render.');
  process.exit(current ? 1 : 0);
}

module.exports = { scanHistory, scanCurrent, PATTERNS };
