// Admin > AI status: is the AI working (a tiny test call), which model, how many calls today, rate
// limits and keyword fallbacks. And campus events are AI-tagged only once per title + description.
// The AI is faked in this process (no real calls); the test removes the counts it adds.
// Backend must be running:
//   node scripts/test-ai-status.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AiStat = require('../models/AiStat');
const CampusEvent = require('../models/CampusEvent');
const ai = require('../utils/ai');
const { importFeed } = require('../utils/campusEvents');

const API = process.env.API || 'http://localhost:5000';
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', rel), 'utf8');
const DAY = 24 * 3600e3;
let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};
const call = async (url, token) => {
  const res = await fetch(`${API}${url}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};
const today = () => new Date().toISOString().slice(0, 10);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const admin = await User.create({ email: `ai-admin-${Date.now()}@example.com`, password: 'x', name: 'AI Admin', role: 'admin' });
  const member = await User.findOne({ email: 'user5@seed.test' }).lean();
  const ta = jwt.sign({ id: admin._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const tm = jwt.sign({ id: member._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const realFetch = global.fetch;
  const env = { key: process.env.GEMINI_API_KEY, base: process.env.GEMINI_BASE_URL, model: process.env.GEMINI_MODEL, backup: process.env.GEMINI_BACKUP_MODEL };
  const DOMAIN = `ai-cache-${Date.now()}.edu`;
  try {
    check((await call('/api/admin/ai-status?test=0', tm)).status === 403, 'only admins see the AI status');
    const before = (await call('/api/admin/ai-status?test=0', ta)).data;
    check(typeof before.configured === 'boolean' && before.week.length === 7 && 'rateLimited' in before.today && 'fallbacks' in before.today, 'it reports the key, model, today’s use and the last 7 days');

    // --- Counting: Gemma is rate limited, the backup answers ---
    Object.assign(process.env, { GEMINI_API_KEY: 'test-key', GEMINI_BASE_URL: 'https://ai.test/v1beta', GEMINI_MODEL: 'test-main', GEMINI_BACKUP_MODEL: 'test-backup' });
    global.fetch = async (url) => {
      if (String(url).startsWith('https://ai.test/')) {
        if (String(url).includes('test-main')) return new Response('{}', { status: 429 });
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }), { status: 200 });
      }
      return realFetch(url);
    };
    const answer = await ai.askJSON('test', { expectKey: 'ok' });
    ai.noteFallback('test feature');
    global.fetch = realFetch;
    check(answer.model === 'test-backup', 'when the main model is rate limited, the backup answers');
    await wait(400); // counting never slows a call down, so it lands a moment later
    const after = (await call('/api/admin/ai-status?test=0', ta)).data;
    check(after.today.calls === before.today.calls + 1 && after.today.ok === before.today.ok + 1, `the call is counted (${before.today.calls} -> ${after.today.calls})`);
    check(after.today.rateLimited === before.today.rateLimited + 1, 'and the rate limit (429)');
    check(after.today.byModel['test-backup'] >= 1, 'and which model answered');
    check(after.today.fallbacks === before.today.fallbacks + 1 && after.today.fallbackBy['test feature'] >= 1, 'keyword fallbacks are counted per feature');
    await AiStat.updateOne({ day: today() }, { $inc: { calls: -1, ok: -1, rateLimited: -1, fallbacks: -1, 'byModel.test-backup': -1, 'fallbackBy.test feature': -1 } });

    // --- Campus events are AI-tagged once ---
    Object.assign(process.env, { GEMINI_API_KEY: env.key || '', GEMINI_BASE_URL: env.base || '', GEMINI_MODEL: env.model || '', GEMINI_BACKUP_MODEL: env.backup || '' });
    const stamp = (n) => new Date(Date.now() + n * DAY).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    const feed = (startDay, title2) =>
      `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nSUMMARY:Open Mic Night\r\nDTSTART:${stamp(startDay)}\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:b\r\nSUMMARY:${title2}\r\nDTSTART:${stamp(3)}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
    let tagged = [];
    const tagger = async (events) => {
      tagged.push(...events.map((e) => e.uid));
      return events.map(() => ({ cards: ['Music'], tags: ['singing'], source: 'ai' }));
    };
    const uni = { domain: DOMAIN };
    const f = { url: 'https://example.test/cal.ics', type: 'ical' };
    await importFeed(uni, f, { fetchText: async () => feed(2, 'Chess Club'), tagger });
    check(tagged.sort().join() === 'a,b', 'new events are tagged');
    tagged = [];
    await importFeed(uni, f, { fetchText: async () => feed(4, 'Chess Club'), tagger });
    const moved = await CampusEvent.findOne({ domain: DOMAIN, uid: 'a' }).lean();
    check(tagged.length === 0 && moved.cards[0] === 'Music' && moved.tagSource === 'ai', 'a moved event keeps its AI tags without another AI call');
    tagged = [];
    await importFeed(uni, f, { fetchText: async () => feed(4, 'Chess Club: Spring Tournament'), tagger });
    check(tagged.join() === 'b', 'only an event whose title or description changed is tagged again');
    tagged = [];
    await importFeed(uni, f, { fetchText: async () => feed(4, 'Chess Club: Spring Tournament'), tagger });
    check(tagged.length === 0, 'the daily import of an unchanged calendar makes no AI calls');

    check(/<AdminAiStatus/.test(read('pages/Admin.jsx')) && /Rate limited/.test(read('components/AdminAiStatus.jsx')) && /Fell back to keywords/.test(read('components/AdminAiStatus.jsx')), 'the Admin page has the AI status card');
  } finally {
    global.fetch = realFetch;
    Object.assign(process.env, { GEMINI_API_KEY: env.key || '', GEMINI_BASE_URL: env.base || '', GEMINI_MODEL: env.model || '', GEMINI_BACKUP_MODEL: env.backup || '' });
    await CampusEvent.deleteMany({ domain: DOMAIN });
    await User.deleteOne({ _id: admin._id });
    await mongoose.disconnect();
  }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
