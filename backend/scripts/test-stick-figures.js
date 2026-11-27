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
  // Really bright (saturated) colours, and no yellow that would melt into the beige map
  const hsl = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    let h = 0;
    if (d) h = max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
    return { h: (h + 360) % 360, s: sat };
  };
  // Clear basic colours that sit well on the map: not dull, not neon
  const hslL = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
  };
  const offTone = options.colors.filter((c) => c.id !== 'ink' && (hsl(c.hex).s < 0.4 || hsl(c.hex).s > 0.75 || hslL(c.hex) < 0.35 || hslL(c.hex) > 0.6));
  check(offTone.length === 0, `colours are clear but easy on the eyes (off: ${offTone.map((c) => c.label).join(', ') || 'none'})`);
  check(!options.colors.some((c) => hsl(c.hex).h > 40 && hsl(c.hex).h < 75), 'no yellow figure colours');
  check(/drop-shadow\(1px 0 0 #fff\)/.test(read('components/LivingMap.css')), 'figures get a white outline on the map so they stand out');
  check(!/var\(--accent\)/.test(read('components/LivingMap.css')) && !/bg-accent/.test(read('components/LivingMap.jsx')), 'the map does not use the yellow accent');
  check(figures.ALLOWED.hair.join() === 'none,short,long,curly,buns', 'hair: none, short, long, curly, buns');
  check(figures.ALLOWED.body.join() === 'short,tall,round', 'body: short, tall, round');
  check(figures.ALLOWED.eyes.join() === 'dots,happy,sleepy,none', 'eyes: dots, happy, sleepy, none');
  check(figures.ALLOWED.hat.join() === 'none,cap,beanie,tophat', 'hat: none, cap, beanie, top hat');

  // --- Validation ---
  const good = { color: 'violet', body: 'tall', hair: 'curly', eyes: 'happy', arms: 'many', hat: 'tophat', accessory: 'scarf', accColor: 'green', aid: 'wheelchair' };
  check(figures.validateFigure(good).figure?.hat === 'tophat', 'a valid figure passes');
  check(Object.keys(figures.validateFigure({ ...good, wings: 'yes' }).figure).length === 9, 'extra keys are dropped');
  check(figures.ALLOWED.arms.join() === 'relaxed,wave,cheer,hips,point,many', 'arms are gestures: relaxed, wave, cheer, hands on hips, point, too many');
  check(figures.ALLOWED.accessory.join() === 'none,glasses,sunglasses,scarf,headphones,backpack', 'accessories: glasses, sunglasses, scarf, headphones, backpack');
  check(figures.ALLOWED.accColor.length === 8, 'hats and accessories have their own colour (8 to pick from)');
  check(['wheelchair', 'cane', 'whitecane', 'crutches', 'hearing', 'prosthetic'].every((a) => figures.ALLOWED.aid.includes(a)), 'accessibility: wheelchair, cane, white cane, crutches, hearing aid, prosthetic leg');
  check(Boolean(figures.validateFigure({ ...good, hair: 'mohawk' }).error), 'hair that does not exist is rejected');
  check(Boolean(figures.validateFigure({ ...good, color: 'purple' }).error), 'a color outside the swatches is rejected');
  check(Boolean(figures.validateFigure({ ...good, hat: 'crown' }).error), 'a hat that does not exist is rejected');
  check(Boolean(figures.validateFigure({ ...good, body: undefined }).error), 'a missing part is rejected');
  check(Boolean(figures.validateFigure('tophat').error), 'something that is not an object is rejected');
  const randoms = Array.from({ length: 300 }, () => figures.randomFigure());
  check(randoms.every(isValid), 'Surprise me always gives an allowed combination');
  check(randoms.every((f) => f.aid === 'none'), 'random figures never get an accessibility aid (only the person picks it)');
  check(figures.randomFigure('wheelchair').aid === 'wheelchair', 'Surprise me keeps the accessibility aid someone chose');

  // --- Describe it (fake AI) ---
  const realAsk = ai.askJSON;
  let askedPrompt = '';
  ai.askJSON = async (prompt) => {
    askedPrompt = prompt;
    return { data: { figure: { color: 'Violet', body: 'tall', hair: 'long', eyes: 'dots', arms: 'many', hat: 'tophat', accessory: 'glasses', accColor: 'coral' } }, model: 'test' };
  };
  let d = await figures.describeFigure('tall purple person with long hair, a top hat and lots of arms');
  check(d.source === 'ai' && d.figure.color === 'violet' && d.figure.hair === 'long' && d.figure.hat === 'tophat' && d.figure.arms === 'many', 'the AI answer is used when every part is allowed');
  check(/never assume a gender/.test(askedPrompt), 'the AI is told never to assume a gender');
  check(d.figure.aid === 'none' && d.figure.accessory === 'glasses', 'no aid unless asked; the accessory is used');
  ai.askJSON = async () => ({ data: { figure: { ...good, aid: 'wheelchair' } }, model: 'test' });
  d = await figures.describeFigure('person in a wheelchair with a green scarf');
  check(d.source === 'ai' && d.figure.aid === 'wheelchair', 'asking for a wheelchair gives one');
  check(/ONLY these exact ids/.test(askedPrompt) && /tophat/.test(askedPrompt), 'the prompt lists the allowed options only');

  ai.askJSON = async () => ({ data: { figure: { ...good, body: 'giant', eyes: 'laser', hat: 'crown' } }, model: 'test' });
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
  const missing = await User.countDocuments({ $or: [{ 'figure.color': { $exists: false } }, { 'figure.hair': { $exists: false } }, { 'figure.aid': { $exists: false } }] });
  check(missing === 0, `every account has a figure with hair (${missing} missing)`);
  // An old earthy color moves to the bright one that replaced it
  const tmp = await User.collection.insertOne({ email: `figure-test-${Date.now()}@test.invalid`, name: 'x', figure: { color: 'plum', body: 'short', eyes: 'dots', arms: 'two', hat: 'none' } });
  await figures.giveMissingFigures(User);
  const upgraded = await User.findById(tmp.insertedId).lean();
  check(upgraded.figure.color === 'violet' && figures.ALLOWED.hair.includes(upgraded.figure.hair), 'old figures get the new bright color and some hair');
  check(upgraded.figure.arms === 'relaxed' && upgraded.figure.aid === 'none' && upgraded.figure.accessory === 'none' && isValid(upgraded.figure), 'old figures get the new parts (old "2 arms" becomes relaxed)');
  await User.deleteOne({ _id: tmp.insertedId });
  await mongoose.disconnect();

  // --- Saving through the API ---
  const u = await login(6);
  const me = await call('GET', '/api/users/me', u.token);
  check(isValid(me.data.figure), 'GET /api/users/me includes my figure');
  const original = me.data.figure;
  const saved = await call('PUT', '/api/users/me/figure', u.token, good);
  check(saved.status === 200 && saved.data.figure.hat === 'tophat', 'PUT /api/users/me/figure saves it');
  check((await call('GET', '/api/users/me', u.token)).data.figure.color === 'violet', 'the saved figure comes back');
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

  // --- Seeded people: a good mix of every colour, gesture, accessory and aid ---
  await mongoose.connect(process.env.MONGO_URI);
  const seedUsers = await User.find({ email: /@seed\.test$/ }).select('figure city').lean();
  const seeded = seedUsers.map((u) => u.figure);
  const byPlace = {};
  seedUsers.forEach((u) => (byPlace[u.city] = [...(byPlace[u.city] || []), u.figure.color]));
  const clash = Object.entries(byPlace).filter(([, cs]) => new Set(cs).size !== cs.length);
  check(clash.length === 0, `people in the same place have different colours (clash: ${clash.map(([c]) => c).join(', ') || 'none'})`);
  await mongoose.disconnect();
  for (const part of ['color', 'arms', 'accessory', 'hair', 'body']) {
    const used = new Set(seeded.map((f) => f[part]));
    const missingIds = figures.ALLOWED[part].filter((id) => !used.has(id));
    check(missingIds.length === 0, `seeded people use every ${part} (missing: ${missingIds.join(', ') || 'none'})`);
  }
  check(new Set(seeded.map((f) => f.aid).filter((a) => a !== 'none')).size >= 3, 'some seeded people use accessibility aids');
  const perColour = Object.values(seeded.reduce((n, f) => ({ ...n, [f.color]: (n[f.color] || 0) + 1 }), {}));
  check(Math.max(...perColour) - Math.min(...perColour) <= 1, `seeded colours are spread evenly (${perColour.join(', ')})`);

  // --- The drawing and the builder ---
  const svg = read('components/StickFigure.jsx');
  check(['tall', 'short', 'round'].every((b) => svg.includes(`${b}: {`)) && /'cap'/.test(svg) && /'beanie'/.test(svg) && /'tophat'/.test(svg), 'StickFigure draws every body and hat');
  check(['short', 'long', 'curly', 'buns'].every((h) => svg.includes(`kind === '${h}'`)), 'StickFigure draws every hairstyle');
  check(['glasses', 'sunglasses', 'scarf', 'headphones'].every((a) => svg.includes(`kind === '${a}'`)) && /Backpack/.test(svg), 'StickFigure draws every accessory');
  check(['wheelchair', 'prosthetic', 'cane', 'whitecane', 'crutches', 'hearing'].every((a) => svg.includes(`'${a}'`)), 'StickFigure draws every accessibility aid');
  check(['wave', 'cheer', 'hips', 'point'].every((g) => svg.includes(`case '${g}'`)) && /fig-wave/.test(read('components/StickFigure.css')), 'StickFigure draws every gesture, and the wave moves');
  const builder2 = read('components/CharacterBuilder.jsx');
  check(/Accessibility/.test(builder2) && /Hat & accessory colour/.test(builder2), 'the builder has accessibility and an accessory colour');
  check(!/guy|girl|boy/i.test(read('components/CharacterBuilder.jsx')), 'the builder uses gender-neutral words');
  check(/'many'/.test(svg) && /manyArms: 10/.test(svg) && /manyArms: 6/.test(svg), '"Too many" draws 6-10 wiggly arms');
  const builder = read('components/CharacterBuilder.jsx');
  check(/Surprise me/.test(builder) && /Describe it/.test(builder) && /aria-live="polite"/.test(builder), 'builder has a live preview, Surprise me and Describe it');
  check(/setFigure\(\(f\) => surprise\(f\?\.aid\)\)/.test(builder.slice(builder.indexOf('const describe'))), 'the builder falls back to Surprise me if the request fails');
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
