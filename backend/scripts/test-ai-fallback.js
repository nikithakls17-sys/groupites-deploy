// Task: Gemma fallback. Run with the backend running:
//   node scripts/test-ai-fallback.js
// Uses fake AI answers (no network) so failures and timeouts can be tested on purpose.
// Only touches its own test tags and posts, and removes them at the end.
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const ai = require('../utils/ai');
const { checkTag } = require('../utils/sortInterests');
const aiRetry = require('../utils/aiRetry');
const Tag = require('../models/Tag');
const Post = require('../models/Post');
const User = require('../models/User');
const CategoryCount = require('../models/CategoryCount');

const STAMP = Date.now();
let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

const realAsk = ai.askJSON;
const realConfigured = ai.isConfigured;
const answer = (data) => {
  ai.askJSON = async () => ({ data, model: 'test-model' });
};
const fail = (message) => {
  ai.askJSON = async () => {
    throw new Error(message);
  };
};

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  ai.isConfigured = () => true; // as if keys were set, whatever this laptop has
  const created = { tags: [], posts: [] };
  try {
    // --- The 8-second limit ---
    check(ai.DEFAULT_TIMEOUT_MS === 8000, 'AI calls give up after 8 seconds');
    const sorter = fs.readFileSync(path.join(__dirname, '..', 'utils', 'sortInterests.js'), 'utf8');
    check(!/AI_TIMEOUT_MS\s*=\s*15000/.test(sorter) && /ai\.askJSON/.test(sorter), 'skill sorting uses that 8-second limit (no longer 15 s)');

    // --- When Gemma fails or is too slow, the tag still saves ---
    fail('AI took longer than 8 s');
    const odd = await checkTag(`Zorbing ${STAMP}`);
    check(odd.valid && odd.source === 'keywords' && odd.aiPending === true, 'a timeout still saves the tag, marked to be retried');
    check(odd.cards.length === 0, '...as Uncategorized when no card keyword fits');
    fail('gemma-4-26b-a4b-it answered 503');
    const guitar = await checkTag('guitar lessons');
    check(guitar.valid && guitar.aiPending && guitar.cards.includes('Music'), 'a failed call still sorts by keywords when one fits (guitar -> Music)');
    const route = fs.readFileSync(path.join(__dirname, '..', 'routes', 'tags.js'), 'utf8');
    check(/aiPending: Boolean\(check\.aiPending\)/.test(route), 'adding a skill saves that retry mark on the shared tag');
    const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'pages', 'Interests.jsx'), 'utf8');
    check(/card \|\| 'Uncategorized'/.test(ui), 'the Skills & Interests page lists them under "Uncategorized"');

    answer({ valid: true, canonical: 'Zorbing', cards: ['Outdoors'] });
    const ok = await checkTag(`Zorbing ${STAMP}`);
    check(ok.source === 'ai' && !ok.aiPending && ok.cards[0] === 'Outdoors', 'when Gemma answers, its cards are used and nothing is retried');

    // --- Retried later ---
    const tag = await Tag.create({ name: `zorbing ${STAMP}`, label: `Zorbing ${STAMP}`, categories: [], source: 'keywords', aiPending: true });
    const stubborn = await Tag.create({ name: `stubborn ${STAMP}`, label: `Stubborn ${STAMP}`, categories: [], source: 'keywords', aiPending: true });
    created.tags.push(tag._id, stubborn._id);
    const mine = { tags: { name: new RegExp(String(STAMP)) }, posts: { text: new RegExp(String(STAMP)) } };

    fail('still busy');
    await aiRetry.runOnce(mine);
    const afterFail = await Tag.findById(tag._id).lean();
    check(afterFail.aiPending === true && afterFail.aiAttempts === 1, 'a retry that fails again counts the attempt and keeps it for later');

    answer({ valid: true, canonical: 'Zorbing', cards: ['Outdoors', 'Sports & Fitness'] });
    await Tag.updateOne({ _id: stubborn._id }, { aiAttempts: aiRetry.MAX_ATTEMPTS });
    const run = await aiRetry.runOnce(mine);
    const fixed = await Tag.findById(tag._id).lean();
    check(run.tags.fixed === 1 && fixed.aiPending === false && [...fixed.categories].sort().join() === 'Outdoors,Sports & Fitness', 'a later retry that works moves the tag out of Uncategorized');
    check(fixed.label === `Zorbing ${STAMP}`, '...without renaming it (profiles keep their saved names)');
    check((await Tag.findById(stubborn._id).lean()).aiPending === true, `after ${aiRetry.MAX_ATTEMPTS} failed tries it stops retrying`);

    // --- Posts whose check failed are retried too ---
    const author = await User.findOne({ email: 'user13@seed.test' }).select('_id').lean();
    const held = (text, extra = {}) =>
      Post.create({ author: author._id, category: 'Outdoors', text: `${text} ${STAMP}`, status: 'pending', moderation: { by: 'check-failed', reason: 'test', ...extra } });
    const good = await held('Kayaking on Saturday');
    const bad = await held('Totally legit money scheme');
    const pics = await held('Photo walk', { imagesPending: true });
    created.posts.push(good._id, bad._id, pics._id);

    const before = (await CategoryCount.findOne({ category: 'Outdoors' }).lean())?.count || 0;
    ai.askJSON = async (prompt) => ({
      data: /money scheme/.test(prompt) ? { allowed: false, categories: ['spam'] } : { allowed: true, categories: [] },
      model: 'test-model',
    });
    const postRun = await aiRetry.runOnce(mine);
    check(postRun.posts.live === 1 && (await Post.findById(good._id).lean()).status === 'live', 'a pending post goes live when the retry says it is fine');
    check((await CategoryCount.findOne({ category: 'Outdoors' }).lean()).count === before + 1, '...and the card count includes it');
    const badAfter = await Post.findById(bad._id).lean();
    check(badAfter.status === 'rejected' && /spam/.test(badAfter.moderation.reason), 'a pending post the retry flags is rejected with the reason');
    check((await Post.findById(pics._id).lean()).status === 'pending', 'posts waiting for a picture review stay with the admins');
  } finally {
    ai.askJSON = realAsk;
    ai.isConfigured = realConfigured;
    const liveCount = await Post.countDocuments({ _id: { $in: created.posts }, status: 'live' });
    await Tag.deleteMany({ _id: { $in: created.tags } });
    await Post.deleteMany({ _id: { $in: created.posts } });
    if (liveCount) await CategoryCount.bump('Outdoors', -liveCount);
    await mongoose.disconnect();
  }

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
