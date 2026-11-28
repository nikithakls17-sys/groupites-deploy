// Retries AI checks that failed or took too long the first time:
//  - skills & interests saved by keywords / as Uncategorized (Tag.aiPending): ask Gemma again and
//    update their cards (the name stays as people saved it on their profiles)
//  - posts held as "pending" because the text check failed (moderation.by = check-failed): check
//    again; allowed -> live, flagged -> rejected. Posts waiting for a picture review stay for admins.
// Runs every RETRY_MINUTES while the server is up; each item gets MAX_ATTEMPTS tries.
const Tag = require('../models/Tag');
const Post = require('../models/Post');
const CategoryCount = require('../models/CategoryCount');
const ai = require('./ai');
const { checkWithAI } = require('./sortInterests');
const { moderateText } = require('./moderation');
const { aiTopic, topicFromText } = require('./mapPlaces');
const { notifyNewPostLater } = require('./notify');

const RETRY_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const BATCH = 20; // items per run, to stay inside the free AI limits

async function retryTags(only = {}) {
  const tags = await Tag.find({ ...only, aiPending: true, aiAttempts: { $lt: MAX_ATTEMPTS } }).limit(BATCH);
  let fixed = 0;
  for (const tag of tags) {
    try {
      const check = await checkWithAI(tag.label, []);
      // Not a real skill by the AI's judgement: keep it (people already have it on their profile)
      if (check.valid) tag.categories = check.cards;
      tag.source = 'ai';
      tag.aiPending = false;
      fixed += 1;
    } catch {
      tag.aiAttempts += 1;
    }
    await tag.save();
  }
  return { tried: tags.length, fixed };
}

async function retryPosts(only = {}) {
  const posts = await Post.find({
    ...only,
    status: 'pending',
    'moderation.by': 'check-failed',
    'moderation.imagesPending': { $ne: true },
    'moderation.attempts': { $lt: MAX_ATTEMPTS },
  }).limit(BATCH);
  const result = { tried: posts.length, live: 0, rejected: 0 };
  for (const post of posts) {
    const check = await moderateText(post.text);
    const moderation = post.moderation?.toObject?.() || {};
    if (check.verdict === 'allowed') {
      post.status = 'live';
      post.moderation = { ...moderation, by: check.by, reason: '', checkedAt: new Date() };
      await post.save();
      await CategoryCount.bump(post.category, 1);
      notifyNewPostLater(null, post); // null: uses the server's io (utils/notify.js)
      result.live += 1;
    } else if (check.verdict === 'rejected') {
      post.status = 'rejected';
      post.moderation = { ...moderation, by: check.by, reason: check.reason, categories: check.categories, checkedAt: new Date() };
      await post.save();
      result.rejected += 1;
    } else {
      post.moderation = { ...moderation, attempts: (moderation.attempts || 0) + 1, checkedAt: new Date() };
      await post.save();
    }
  }
  return result;
}

// Map speech bubbles: a few AI-written words for new in-person posts (utils/mapPlaces.js). Done
// here, a few at a time, so posting never waits on (or competes with) an extra AI call; until
// then the bubble uses the first words of the post.
const BUBBLES_PER_RUN = 10;
async function writeBubbles(only = {}) {
  const posts = await Post.find({ bubbleTopic: '', mode: { $ne: 'online' }, closed: { $ne: true }, status: 'live', text: { $ne: '' }, ...only })
    .sort({ createdAt: -1 })
    .limit(BUBBLES_PER_RUN)
    .select('category text')
    .lean();
  let written = 0;
  for (const post of posts) {
    const topic = await aiTopic(post);
    // No answer: mark it with the plain words so it isn't asked again and again
    await Post.updateOne({ _id: post._id }, { bubbleTopic: topic || topicFromText(post) });
    if (topic) written += 1;
  }
  return { tried: posts.length, written };
}

// One pass over both. Safe to call any time. `only` narrows it, e.g. { tags: { name: /x/ } } (tests).
async function runOnce(only = {}) {
  if (!ai.isConfigured()) return { tags: { tried: 0, fixed: 0 }, posts: { tried: 0, live: 0, rejected: 0 } };
  return { tags: await retryTags(only.tags), posts: await retryPosts(only.posts), bubbles: await writeBubbles(only.bubbles) };
}

let running = false;
function start() {
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const r = await runOnce();
      if (r.tags.tried || r.posts.tried) {
        console.log(`AI retry: ${r.tags.fixed}/${r.tags.tried} tags sorted, ${r.posts.live} posts approved, ${r.posts.rejected} rejected of ${r.posts.tried}`);
      }
    } catch (err) {
      console.error('AI retry failed:', err.message);
    } finally {
      running = false;
    }
  }, RETRY_MINUTES * 60 * 1000);
  timer.unref();
  return timer;
}

module.exports = { runOnce, writeBubbles, start, MAX_ATTEMPTS, RETRY_MINUTES };
