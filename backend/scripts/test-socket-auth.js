// Task 2 - Socket.io authentication. Checks, with the backend running and the seeded accounts:
//   1. sockets without a valid token are rejected
//   2. only the poster and people who pressed Interested can join a post's group chat
//   3. someone who is refused gets none of the chat's live messages
// Run with:  node scripts/test-socket-auth.js
const { io } = require('../../frontend/node_modules/socket.io-client');

const API = process.env.API || 'http://localhost:5000';
const PASSWORD = 'Password123';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function call(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function login(n) {
  const { status, data } = await call('POST', '/api/auth/login', null, {
    email: `user${n}@seed.test`,
    password: PASSWORD,
  });
  if (!data.token) throw new Error(`Login for user${n} failed (${status}): ${JSON.stringify(data)}`);
  return data.token;
}

// Resolves 'connected' or the error message the server rejected us with
const tryConnect = (auth) =>
  new Promise((resolve) => {
    const socket = io(API, { auth, reconnection: false });
    socket.on('connect', () => resolve({ socket, result: 'connected' }));
    socket.on('connect_error', (err) => {
      socket.close();
      resolve({ socket: null, result: err.message });
    });
  });

// Ask to join a post's chat; gives back the server's answer (or a timeout)
const joinChat = (socket, postId) =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: 'timeout' }), 3000);
    socket.emit('group:join', postId, (reply) => {
      clearTimeout(timer);
      resolve(reply);
    });
  });

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  const t1 = await login(1);
  const t2 = await login(2);
  const t3 = await login(3);

  // 1. Tokens
  const noToken = await tryConnect({});
  check(noToken.result === 'No token provided', 'a socket with no token is rejected');
  const badToken = await tryConnect({ token: 'not-a-real-token' });
  check(badToken.result === 'Invalid or expired token', 'a socket with a bad token is rejected');
  const s1 = await tryConnect({ token: t1 });
  const s2 = await tryConnect({ token: t2 });
  const s3 = await tryConnect({ token: t3 });
  check([s1, s2, s3].every((s) => s.result === 'connected'), 'sockets with valid tokens connect');

  // 2. Who may join a post's group chat
  const post = await call('POST', '/api/posts', t1, { category: 'Entertainment', text: 'Socket auth test post' });
  check(post.status === 201, 'user1 creates a post');
  const postId = post.data.id;

  const inbox3 = [];
  s3.socket.on('group:message', (m) => inbox3.push(m.text));

  check((await joinChat(s1.socket, postId)).ok === true, 'the poster can join the chat');
  check((await joinChat(s2.socket, postId)).ok === false, 'user2 is refused before pressing Interested');

  await call('PUT', `/api/posts/${postId}/interested`, t2);
  check((await joinChat(s2.socket, postId)).ok === true, 'user2 can join after pressing Interested');

  check((await joinChat(s3.socket, postId)).ok === false, 'user3 never pressed Interested and is refused');
  check((await joinChat(s3.socket, 'not-a-valid-id')).ok === false, 'a bad post id is refused');

  // 3. A refused user gets nothing live
  await call('POST', `/api/posts/${postId}/chat`, t1, { text: 'only for members' });
  await wait(500);
  check(!inbox3.includes('only for members'), 'the refused user does not receive the live message');

  // Leaving takes the access away again
  await call('DELETE', `/api/posts/${postId}/interested`, t2);
  check((await joinChat(s2.socket, postId)).ok === false, 'user2 is refused again after removing Interested');

  const removed = await call('DELETE', `/api/posts/${postId}`, t1); // clean up the test post
  console.log('Delete test post said:', removed.status);
  [s1, s2, s3].forEach((s) => s.socket?.close());
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
