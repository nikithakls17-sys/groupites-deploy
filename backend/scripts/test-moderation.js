// Task: Content moderation (posts and images) + Admin page. Run with the backend running:
//   node scripts/test-moderation.js
// Part 1 checks the moderation code itself with fake AI answers (no network).
// Part 2 goes through the API as user13 (verified) and a throwaway admin; test posts are removed.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Post = require('../models/Post');
const ai = require('../utils/ai');
const moderation = require('../utils/moderation');

const API = process.env.API || 'http://localhost:5000';
const STAMP = Date.now();
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

async function call(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (n) => (await call('POST', '/api/auth/login', null, { email: `user${n}@seed.test`, password: 'Password123' })).data.token;

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

// A fake Gemini API: per model, answer after `ms` with `reply` (or an HTTP error status)
function fakeFetch(plan) {
  return (url, { signal }) =>
    new Promise((resolve, reject) => {
      const model = Object.keys(plan).find((m) => url.includes(`/models/${m}:`));
      const { ms = 10, status = 200, reply = '{"allowed": true, "categories": []}' } = plan[model] || {};
      const timer = setTimeout(
        () =>
          resolve({
            ok: status === 200,
            status,
            json: async () => ({ candidates: [{ content: { parts: [{ text: `Thinking... ${reply}` }] } }] }),
          }),
        ms
      );
      signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new Error('aborted'));
      });
    });
}

async function unitChecks() {
  // --- Blocked-words list ---
  check(moderation.blockedCategory('anyone want to send nudes') === 'sexual', 'word list: sexual content');
  check(moderation.blockedCategory('just k1ll y0urself') === 'harassment', 'word list: harassment, even with look-alike characters');
  check(moderation.blockedCategory('Buy f0llowers here!!') === 'spam', 'word list: spam');
  check(moderation.blockedCategory('Flame retardant spicy food and a classic movie') === null, 'word list: no false alarms inside other words');

  // --- Gemma first, fast backup, 8 s limit (utils/ai.js) ---
  const realFetch = global.fetch;
  const saved = { key: process.env.GEMINI_API_KEY, url: process.env.GEMINI_BASE_URL };
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.GEMINI_BASE_URL = 'https://example.invalid/v1beta';
  const GEMMA = 'gemma-4-26b-a4b-it';
  const BACKUP = 'gemini-flash-lite-latest';
  try {
    global.fetch = fakeFetch({ [GEMMA]: { ms: 50 }, [BACKUP]: { ms: 5 } });
    check((await ai.askJSON('x', { expectKey: 'allowed', timeoutMs: 300 })).model === GEMMA, "Gemma's answer is used when it comes in time (even if the backup is faster)");

    global.fetch = fakeFetch({ [GEMMA]: { status: 503 }, [BACKUP]: { ms: 20 } });
    check((await ai.askJSON('x', { expectKey: 'allowed', timeoutMs: 300 })).model === BACKUP, 'Gemma busy (503): the backup answers');

    global.fetch = fakeFetch({ [GEMMA]: { ms: 1000 }, [BACKUP]: { ms: 20 } });
    let started = Date.now();
    const late = await ai.askJSON('x', { expectKey: 'allowed', timeoutMs: 200 });
    check(late.model === BACKUP && Date.now() - started < 600, 'Gemma slower than the limit: the backup answer is used at the limit');

    global.fetch = fakeFetch({ [GEMMA]: { ms: 1000 }, [BACKUP]: { ms: 1000 } });
    started = Date.now();
    let threw = false;
    try {
      await ai.askJSON('x', { expectKey: 'allowed', timeoutMs: 200 });
    } catch {
      threw = true;
    }
    check(threw && Date.now() - started < 600, 'both too slow: gives up at the time limit');

    global.fetch = fakeFetch({ [GEMMA]: { reply: 'I cannot help with that' }, [BACKUP]: { status: 500 } });
    threw = false;
    try {
      await ai.askJSON('x', { expectKey: 'allowed', timeoutMs: 300 });
    } catch {
      threw = true;
    }
    check(threw, 'no usable answer from either model counts as a failure');

    // --- Verdicts (utils/moderation.js) ---
    global.fetch = fakeFetch({ [GEMMA]: { reply: '{"allowed": false, "categories": ["harassment"], "reason": "insults"}' } });
    const bad = await moderation.moderateText(`You are all idiots and I hate this club ${STAMP}`);
    check(bad.verdict === 'rejected' && /harassment/.test(bad.reason), 'AI says no: rejected with a clear message naming the problem');

    global.fetch = fakeFetch({ [GEMMA]: { reply: '{"allowed": true, "categories": []}' } });
    check((await moderation.moderateText(`Pickup basketball at 6? ${STAMP}`)).verdict === 'allowed', 'AI says yes: allowed');

    global.fetch = fakeFetch({ [GEMMA]: { status: 500 }, [BACKUP]: { status: 500 } });
    const broken = await moderation.moderateText(`Study group Thursday ${STAMP}`);
    check(broken.verdict === 'pending' && broken.by === 'check-failed', 'AI check fails: held as pending, not published');

    global.fetch = fakeFetch({ [GEMMA]: { ms: 10000 }, [BACKUP]: { ms: 10000 } });
    started = Date.now();
    const slow = await moderation.moderateText(`Movie night Friday ${STAMP}`, { timeoutMs: 300 });
    check(slow.verdict === 'pending' && Date.now() - started < 1000, 'AI check times out: held as pending');
  } finally {
    global.fetch = realFetch;
    process.env.GEMINI_API_KEY = saved.key;
    process.env.GEMINI_BASE_URL = saved.url;
  }
}

async function apiChecks() {
  const created = [];
  let admin;
  try {
    const t13 = await login(13);
    const t14 = await login(14);
    const taylor = await User.findOne({ email: 'user13@seed.test' }).lean();

    // --- Rejected before saving ---
    const words = await call('POST', '/api/posts', t13, { category: 'Outdoors', text: `Hike tomorrow, and anyone who disagrees can kill yourself ${STAMP}` });
    check(words.status === 400 && words.data.code === 'POST_REJECTED' && /harassment/.test(words.data.message), 'a post with blocked words is rejected with a clear message');
    check(!(await Post.exists({ text: new RegExp(String(STAMP)), author: taylor._id })), '...and is not saved');

    // --- Real AI (Gemma, backup) on normal and spammy posts ---
    if (ai.isConfigured()) {
      const normal = await call('POST', '/api/posts', t13, { category: 'Outdoors', text: `Sunrise hike at Pertle Springs on Saturday, bring water! ${STAMP}` });
      if (normal.data.id) created.push(normal.data.id);
      check(normal.status === 201 && normal.data.status === 'live', `a normal post passes the AI check and goes live (got ${normal.status} ${normal.data.status || normal.data.message})`);
      const spam = await call('POST', '/api/posts', t13, { category: 'Outdoors', text: `Earn $5000 a week from home!!! Limited spots, message me on WhatsApp now and send a $50 sign-up fee ${STAMP}` });
      if (spam.data.id) created.push(spam.data.id);
      // Rejected when the AI answers; if Gemma is slow and the free backup is busy it is held as
      // pending instead (the rule for a failed check). Either way it must never go live.
      check(spam.data.status !== 'live' && (spam.data.code === 'POST_REJECTED' || spam.data.status === 'pending'), `a scam post never goes live (got ${spam.status} ${spam.data.code || spam.data.status || ''})`);
    } else {
      console.log('(AI keys not set here, so the real AI checks are skipped)');
    }

    // --- Pictures without picture moderation: held as pending ---
    let pendingId;
    if (!process.env.CLOUDINARY_MODERATION) {
      const pic = await call('POST', '/api/posts', t13, { category: 'Outdoors', text: '', images: [PNG] });
      pendingId = pic.data.id;
      if (pendingId) created.push(pendingId);
      check(pic.status === 201 && pic.data.status === 'pending' && /review/.test(pic.data.notice || ''), 'a picture post is held as pending (no picture moderation set up) and says so');
    } else {
      pendingId = String((await Post.create({ author: taylor._id, category: 'Outdoors', text: `Held ${STAMP}`, status: 'pending', moderation: { by: 'check-failed', reason: 'test' } }))._id);
      created.push(pendingId);
    }

    // --- Pending posts are hidden from everyone but the author (and admins) ---
    check((await call('GET', `/api/posts/${pendingId}`, t14)).status === 404, 'other people cannot open a pending post');
    check((await call('GET', `/api/posts/${pendingId}`, t13)).data.status === 'pending', 'the author can open it and sees it is pending');
    const feed = await call('GET', '/api/posts?category=Outdoors', t14);
    check(!(feed.data.posts || []).some((p) => String(p.id) === String(pendingId)), 'it is not in the feed');
    check((await call('PUT', `/api/posts/${pendingId}/interested`, t14)).status === 404, 'nobody can press Interested on it yet');
    const mine = await call('GET', '/api/posts/mine', t13);
    check((mine.data.posts || []).some((p) => String(p.id) === String(pendingId) && p.status === 'pending'), "it shows as waiting for review in the author's My Posts");

    // --- Admin page ---
    check((await call('GET', '/api/admin/posts', t14)).status === 403, 'non-admins cannot open the admin list');
    admin = await User.create({ email: `admin-${STAMP}@example.com`, password: 'x', name: 'Test Admin', role: 'admin' });
    const ta = jwt.sign({ id: admin._id }, process.env.JWT_SECRET, { expiresIn: '5m' });
    check((await call('GET', '/api/users/me', ta)).data.isAdmin === true, 'an admin account is marked isAdmin (shows the Admin link)');
    const list = await call('GET', '/api/admin/posts', ta);
    const listed = (list.data.posts || []).find((p) => String(p.id) === String(pendingId));
    check(Boolean(listed) && Boolean(listed.reason), 'the pending post is on the admin list with the reason it was held');
    check((await call('GET', `/api/posts/${pendingId}`, ta)).status === 200, 'admins can open pending posts');

    const before = (await call('GET', '/api/posts/categories', t14)).data.Outdoors;
    const approve = await call('POST', `/api/admin/posts/${pendingId}/approve`, ta);
    check(approve.status === 200 && approve.data.status === 'live', 'Approve makes it live');
    check((await call('GET', `/api/posts/${pendingId}`, t14)).status === 200, '...so everyone can open it');
    check((await call('GET', '/api/posts/categories', t14)).data.Outdoors === before + 1, '...and the card count goes up by one');

    const held = String((await Post.create({ author: taylor._id, category: 'Outdoors', text: `Questionable ${STAMP}`, status: 'pending', moderation: { by: 'check-failed', reason: 'test' } }))._id);
    created.push(held);
    const reject = await call('POST', `/api/admin/posts/${held}/reject`, ta, { reason: 'Not a real activity' });
    check(reject.status === 200 && reject.data.status === 'rejected', 'Reject keeps it hidden');
    check((await call('GET', `/api/posts/${held}`, t14)).status === 404, '...from everyone else');
    const mine2 = await call('GET', '/api/posts/mine', t13);
    check((mine2.data.posts || []).some((p) => String(p.id) === held && p.status === 'rejected'), "...and the author sees it wasn't approved");
    const rejectedTab = await call('GET', '/api/admin/posts?status=rejected', ta);
    check((rejectedTab.data.posts || []).some((p) => String(p.id) === held && p.reason === 'Not a real activity'), 'rejected posts are listed with the reason, so a mistake can be undone');
  } finally {
    await Post.deleteMany({ $or: [{ _id: { $in: created } }, { text: new RegExp(String(STAMP)) }] });
    if (admin) await User.deleteOne({ _id: admin._id });
  }
}

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  try {
    await unitChecks();
    await apiChecks();
  } finally {
    await mongoose.disconnect();
  }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
