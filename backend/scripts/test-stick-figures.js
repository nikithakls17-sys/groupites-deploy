// Stick figure characters: the allowed options, Surprise me, the AI "Describe it" (with fake AI
// answers, no network) and saving. Run with the backend running:
//   node scripts/test-stick-figures.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const ai = require('../utils/ai');
const figures = require('../utils/figure');
const User = require('../models/User');
const options = require('../../shared/figure.json');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

async function call(method, url, token, body) {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
async function login(n) {
  const { data } = await call('POST', '/api/auth/login', null, { email: `user${n}@seed.test`, password: 'Password123' });
  return { token: data.token, id: JSON.parse(Buffer.from(data.token.split('.')[1], 'base64url').toString()).id };
}
const isValid = (f) => !figures.validateFigure(f).error;

(async () => {
  // --- The options ---
  check(options.colors.length === 8, '8 color swatches');
  check(figures.ALLOWED.body.join() === 'short,tall,round', 'body: short, tall, round');
  check(figures.ALLOWED.eyes.join() === 'dots,happy,sleepy,none', 'eyes: dots, happy, sleepy, none');
  check(figures.ALLOWED.arms.join() === 'one,two,many', 'arms: 1, 2, too many');
  check(figures.ALLOWED.hat.join() === 'none,cap,beanie,tophat', 'hat: none, cap, beanie, top hat');

  // --- Validation ---
  const good = { color: 'plum', body: 'tall', eyes: 'happy', arms: 'many', hat: 'tophat' };
  check(figures.validateFigure(good).figure?.hat === 'tophat', 'a valid figure passes');
  check(Object.keys(figures.validateFigure({ ...good, wings: 'yes' }).figure).length === 5, 'extra keys are dropped');
  check(Boolean(figures.validateFigure({ ...good, color: 'purple' }).error), 'a color outside the swatches is rejected');
  check(Boolean(figures.validateFigure({ ...good, hat: 'crown' }).error), 'a hat that does not exist is rejected');
  check(Boolean(figures.validateFigure({ ...good, body: undefined }).error), 'a missing part is rejected');
  check(Boolean(figures.validateFigure('tophat').error), 'something that is not an object is rejected');
  check(Array.from({ length: 200 }, figures.randomFigure).every(isValid), 'Surprise me always gives an allowed combination');

  // --- Describe it (fake AI) ---
  const realAsk = ai.askJSON;
  let askedPrompt = '';
  ai.askJSON = async (prompt) => {
    askedPrompt = prompt;
    return { data: { figure: { color: 'Plum', body: 'tall', eyes: 'dots', arms: 'many', hat: 'tophat' } }, model: 'test' };
  };
  let d = await figures.describeFigure('tall purple guy with a top hat and lots of arms');
  check(d.source === 'ai' && d.figure.color === 'plum' && d.figure.hat === 'tophat' && d.figure.arms === 'many', 'the AI answer is used when every part is allowed');
  check(/ONLY these exact ids/.test(askedPrompt) && /tophat/.test(askedPrompt), 'the prompt lists the allowed options only');

  ai.askJSON = async () => ({ data: { figure: { color: 'purple', body: 'giant', eyes: 'laser', arms: 'many', hat: 'crown' } }, model: 'test' });
  d = await figures.describeFigure('a giant with laser eyes and a crown');
  check(d.source === 'random' && isValid(d.figure), 'an AI answer with made-up options falls back to Surprise me');

  ai.askJSON = async () => ({ data: { something: 'else' }, model: 'test' });
  d = await figures.describeFigure('anything');
  check(d.source === 'random' && isValid(d.figure), 'an AI answer without a figure falls back to Surprise me');

  ai.askJSON = async () => {
    throw new Error('AI is busy');
  };
  d = await figures.describeFigure('short and happy');
  check(d.source === 'random' && isValid(d.figure) && /busy/.test(d.reason), 'the AI failing falls back to Surprise me');
  ai.askJSON = realAsk;

  // --- New users get a random one; older ones get one at start-up ---
  check(isValid(new User({ email: 'x@y.z' }).figure), 'a new account gets a random figure');
  await mongoose.connect(process.env.MONGO_URI);
  const missing = await User.countDocuments({ 'figure.color': { $exists: false } });
  check(missing === 0, `every account has a figure (${missing} missing)`);
  await mongoose.disconnect();

  // --- Saving through the API ---
  const u = await login(6);
  const me = await call('GET', '/api/users/me', u.token);
  check(isValid(me.data.figure), 'GET /api/users/me includes my figure');
  const original = me.data.figure;
  const saved = await call('PUT', '/api/users/me/figure', u.token, good);
  check(saved.status === 200 && saved.data.figure.hat === 'tophat', 'PUT /api/users/me/figure saves it');
  check((await call('GET', '/api/users/me', u.token)).data.figure.color === 'plum', 'the saved figure comes back');
  check((await call('PUT', '/api/users/me/figure', u.token, { ...good, eyes: 'lasers' })).status === 400, 'saving an option that does not exist is rejected');
  check((await call('PUT', '/api/users/me/figure', null, good)).status === 401, 'saving needs a login');
  check((await call('POST', '/api/users/me/figure/describe', u.token, { text: '' })).status === 400, 'Describe it needs some words');
  const viewer = await login(7);
  check((await call('GET', `/api/users/${u.id}`, viewer.token)).data.figure?.hat === 'tophat', 'other people see the figure on the profile');
  await call('PUT', '/api/users/me/figure', u.token, original);

  // Posts and group chats carry the author's figure
  const taylor = await login(13);
  const feed = await call('GET', '/api/posts?category=Tech', taylor.token);
  const posts = feed.data.posts || feed.data;
  check(Array.isArray(posts) && posts.length > 0 && posts.every((p) => isValid(p.author?.figure)), 'posts include the author figure');

  // --- The drawing and the builder ---
  const svg = read('components/StickFigure.jsx');
  check(['tall', 'short', 'round'].every((b) => svg.includes(`${b}: {`)) && /'cap'/.test(svg) && /'beanie'/.test(svg) && /'tophat'/.test(svg), 'StickFigure draws every body and hat');
  check(/'many'/.test(svg) && /manyArms: 10/.test(svg) && /manyArms: 6/.test(svg), '"Too many" draws 6-10 wiggly arms');
  const builder = read('components/CharacterBuilder.jsx');
  check(/Surprise me/.test(builder) && /Describe it/.test(builder) && /aria-live="polite"/.test(builder), 'builder has a live preview, Surprise me and Describe it');
  check(/setFigure\(surprise\(\)\)/.test(builder.slice(builder.indexOf('const describe'))), 'the builder falls back to Surprise me if the request fails');
  check(/id: 'character', label: 'My character'/.test(read('pages/Settings.jsx')), 'Settings has a My character section');
  check(/figure=\{/.test(read('components/ChatWindow.jsx')) && /StickFigure/.test(read('components/GroupChat.jsx')), 'figures show in chats');
  check(/StickFigure figure=\{author.figure\}/.test(read('pages/Feed.jsx')), 'figures show on posts');
  check(/StickFigure/.test(read('pages/Profile.jsx')) && /StickFigure/.test(read('pages/UserProfile.jsx')), 'figures show on profiles');

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
