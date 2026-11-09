// Checks the group chat with three seeded accounts: user1 posts, user2 and user3 press Interested,
// then all three should receive each other's messages live. Run with the backend running:
//   node scripts/test-group-chat.js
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

const connect = (token) =>
  new Promise((resolve, reject) => {
    const socket = io(API, { auth: { token } });
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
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

  const post = await call('POST', '/api/posts', t1, { category: 'Entertainment', text: 'Group chat test post' });
    if (post.status !== 201) console.log('Create post said:', post.status, post.data);
    check(post.status === 201, 'user1 creates a post');
  const postId = post.data.id;

  check(
    (await call('GET', `/api/posts/${postId}/chat`, t2)).status === 403,
    'user2 cannot open the chat before pressing Interested'
  );

  const sockets = [await connect(t1), await connect(t2), await connect(t3)];
  const inbox = [[], [], []];
  sockets.forEach((s, i) => s.on('group:message', (m) => inbox[i].push(m.text)));

  check((await call('PUT', `/api/posts/${postId}/interested`, t2)).status === 200, 'user2 presses Interested');
  check((await call('PUT', `/api/posts/${postId}/interested`, t3)).status === 200, 'user3 presses Interested');
  const joined = await new Promise((resolve) => sockets[0].emit('group:join', postId, resolve));
  check(joined?.ok === true, 'user1 (the poster) joins the chat room');

  await call('POST', `/api/posts/${postId}/chat`, t1, { text: 'hello from 1' });
  await call('POST', `/api/posts/${postId}/chat`, t2, { text: 'hello from 2' });
  await call('POST', `/api/posts/${postId}/chat`, t3, { text: 'hello from 3' });
  await wait(500);
  const all = ['hello from 1', 'hello from 2', 'hello from 3'];
  inbox.forEach((got, i) => check(all.every((t) => got.includes(t)), `user${i + 1} received all 3 messages live`));

  const history = await call('GET', `/api/posts/${postId}/chat`, t3);
  check(history.data.messages?.length === 3, 'the history returns the 3 saved messages');

  await call('DELETE', `/api/posts/${postId}/interested`, t3);
  await call('POST', `/api/posts/${postId}/chat`, t1, { text: 'after user3 left' });
  await wait(500);
  check(!inbox[2].includes('after user3 left'), 'user3 stops receiving messages after leaving');
  check(
    (await call('POST', `/api/posts/${postId}/chat`, t3, { text: 'sneaky' })).status === 403,
    'user3 cannot send after leaving'
  );

    const removed = await call('DELETE', `/api/posts/${postId}`, t1); // clean up the test post
  console.log('Delete test post said:', removed.status, removed.data);
  sockets.forEach((s) => s.close());
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
