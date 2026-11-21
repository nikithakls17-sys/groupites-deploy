// Backlog - Typing indicator + read receipts in group chats. Checks, with the backend running and the seeded accounts:
//   1. "typing" reaches the other people in the chat, live, and nobody outside it
//   2. "seen" reaches the chat live, is saved, and comes back with the chat ("Seen by")
//   3. a read mark never moves backwards, and bad message ids are ignored
//   4. people outside the chat (never Interested, or who left) can't send either
// Run with:  node scripts/test-typing-seen.js
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { io } = require('../../frontend/node_modules/socket.io-client');

const API = process.env.API || 'http://localhost:5000';
const PASSWORD = 'Password123';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function call(method, urlPath, token, body) {
  const res = await fetch(`${API}${urlPath}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function login(n) {
  const { status, data } = await call('POST', '/api/auth/login', null, { email: `user${n}@seed.test`, password: PASSWORD });
  if (!data.token) throw new Error(`Login for user${n} failed (${status}): ${JSON.stringify(data)}`);
  return data.token;
}

const connect = (token) =>
  new Promise((resolve, reject) => {
    const socket = io(API, { auth: { token }, reconnection: false });
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
  });

const joinChat = (socket, postId) => new Promise((resolve) => socket.emit('group:join', postId, resolve));

// Everything a socket hears on one event, to look at after a short wait
function listen(socket, event) {
  const heard = [];
  socket.on(event, (e) => heard.push(e));
  return heard;
}

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  const [t1, t2, t3] = [await login(1), await login(2), await login(3)];
  const me2 = (await call('GET', '/api/users/me', t2)).data;
  const [s1, s2, s3] = [await connect(t1), await connect(t2), await connect(t3)];

  const post = await call('POST', '/api/posts', t1, { category: 'Entertainment', text: 'Typing and seen test post' });
  check(post.status === 201, 'user1 creates a post');
  const postId = post.data.id;
  const other = await call('POST', '/api/posts', t1, { category: 'Entertainment', text: 'Another post (for a wrong message id)' });

  try {
    await call('PUT', `/api/posts/${postId}/interested`, t2);
    check((await joinChat(s1, postId)).ok && (await joinChat(s2, postId)).ok, 'the poster and user2 (Interested) are in the chat');

    const typing1 = listen(s1, 'group:typing');
    const typing2 = listen(s2, 'group:typing');
    const typing3 = listen(s3, 'group:typing');
    const seen1 = listen(s1, 'group:seen');
    const seen3 = listen(s3, 'group:seen');

    // 1. Typing
    s2.emit('group:typing', postId, true);
    await wait(400);
    const t = typing1.find((e) => e.post === postId && e.typing);
    check(Boolean(t) && String(t.user.id) === String(me2.id) && t.user.name === me2.name, 'the poster sees "user2 is typing" live, with the name');
    check(typing2.length === 0, 'user2 does not get their own typing back');
    check(typing3.length === 0, 'someone outside the chat hears nothing');
    s2.emit('group:typing', postId, false);
    await wait(400);
    check(typing1.some((e) => e.post === postId && e.typing === false), 'stopping typing reaches the poster');

    const before = typing1.length;
    s3.emit('group:typing', postId, true);
    await wait(400);
    check(typing1.length === before, "someone who isn't in the chat can't send typing to it");

    // 2. Seen
    const m1 = (await call('POST', `/api/posts/${postId}/chat`, t1, { text: 'first message' })).data;
    const m2 = (await call('POST', `/api/posts/${postId}/chat`, t1, { text: 'second message' })).data;
    s2.emit('group:read', postId, m1.id);
    await wait(400);
    const s = seen1.find((e) => e.post === postId);
    check(Boolean(s) && String(s.user.id) === String(me2.id) && String(s.lastRead) === String(m1.id), 'the poster sees "seen by user2" live, up to the right message');
    check(seen3.length === 0, 'someone outside the chat hears nothing');
    let chat = await call('GET', `/api/posts/${postId}/chat`, t1);
    let mark = chat.data.reads?.find((r) => String(r.user.id) === String(me2.id));
    check(Boolean(mark) && String(mark.lastRead) === String(m1.id) && mark.user.name === me2.name, 'opening the chat later shows how far user2 read');

    // 3. Forward only, bad ids ignored
    s2.emit('group:read', postId, m2.id);
    await wait(300);
    s2.emit('group:read', postId, m1.id); // an older tab catching up
    await wait(300);
    chat = await call('GET', `/api/posts/${postId}/chat`, t1);
    mark = chat.data.reads.find((r) => String(r.user.id) === String(me2.id));
    check(String(mark.lastRead) === String(m2.id), 'a read mark never moves backwards');

    const seenBefore = seen1.length;
    const otherMsg = (await call('POST', `/api/posts/${other.data.id}/chat`, t1, { text: 'elsewhere' })).data;
    s2.emit('group:read', postId, otherMsg.id); // a message from a different chat
    s2.emit('group:read', postId, 'not-an-id');
    s3.emit('group:read', postId, m2.id); // not in the chat
    await wait(500);
    check(seen1.length === seenBefore, 'wrong-chat and broken message ids, and outsiders, are ignored');
    chat = await call('GET', `/api/posts/${postId}/chat`, t1);
    check(!chat.data.reads.some((r) => r.user.name === undefined) && chat.data.reads.length === 1, 'only real members show in the read list');

    // 4. Leaving takes it away
    await call('DELETE', `/api/posts/${postId}/interested`, t2);
    await wait(200);
    const typingBefore = typing1.length;
    s2.emit('group:typing', postId, true);
    await wait(400);
    check(typing1.length === typingBefore, 'after leaving, user2 can no longer send typing');
    chat = await call('GET', `/api/posts/${postId}/chat`, t1);
    check(!chat.data.reads.some((r) => String(r.user.id) === String(me2.id)), 'after leaving, user2 drops out of "Seen by"');
  } finally {
    await call('DELETE', `/api/posts/${postId}`, t1);
    await call('DELETE', `/api/posts/${other.data.id}`, t1);
    // Deleting a post also deletes its read marks
    if (process.env.MONGO_URI) {
      await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 3000 });
      const left = await mongoose.connection.db
        .collection('chatreads')
        .countDocuments({ post: { $in: [postId, other.data.id].map((id) => new mongoose.Types.ObjectId(String(id))) } });
      check(left === 0, "deleting a post deletes its chat's read marks");
      await mongoose.disconnect();
    }
    [s1, s2, s3].forEach((s) => s.close());
  }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
