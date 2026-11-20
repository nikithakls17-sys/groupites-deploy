// Task 4 - Chat history paging. Run with the backend running:
//   node scripts/test-chat-history.js
const API = process.env.API || 'http://localhost:5000';
const PASSWORD = 'Password123';
const TOTAL = 120;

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

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  const t1 = await login(1);
  const t2 = await login(2);

  const post = await call('POST', '/api/posts', t1, { category: 'Entertainment', text: 'Chat history test post' });
  check(post.status === 201, 'user1 creates a post');
  const postId = post.data.id;
  await call('PUT', `/api/posts/${postId}/interested`, t2);

  for (let i = 1; i <= TOTAL; i += 1) {
    await call('POST', `/api/posts/${postId}/chat`, i % 2 ? t1 : t2, { text: `msg ${i}` });
  }

  // Page 1: the latest 50
  const p1 = await call('GET', `/api/posts/${postId}/chat`, t2);
  const m1 = p1.data.messages || [];
  check(m1.length === 50, 'the chat opens with 50 messages');
  check(m1[0]?.text === 'msg 71' && m1[49]?.text === 'msg 120', 'they are the latest 50, oldest first (msg 71 to msg 120)');
  check(p1.data.hasMore === true, 'hasMore is true while older messages exist');

  // Page 2: 50 older
  const p2 = await call('GET', `/api/posts/${postId}/chat?before=${m1[0].id}`, t2);
  const m2 = p2.data.messages || [];
  check(m2.length === 50, 'Load earlier brings 50 older messages');
  check(m2[0]?.text === 'msg 21' && m2[49]?.text === 'msg 70', 'they are msg 21 to msg 70, in order');
  check(p2.data.hasMore === true, 'hasMore is still true');

  // Page 3: the last 20
  const p3 = await call('GET', `/api/posts/${postId}/chat?before=${m2[0].id}`, t2);
  const m3 = p3.data.messages || [];
  check(m3.length === 20 && m3[0]?.text === 'msg 1', 'the last page has the 20 oldest messages (msg 1 to msg 20)');
  check(p3.data.hasMore === false, 'hasMore is false at the very beginning');

  // Together: all 120, in order, no duplicates
  const all = [...m3, ...m2, ...m1];
  const ids = new Set(all.map((m) => m.id));
  check(all.length === TOTAL && ids.size === TOTAL, 'all 120 messages arrived with no duplicates');
  check(all.every((m, i) => m.text === `msg ${i + 1}`), 'all 120 are in the right order');

  // Bad input and access
  check((await call('GET', `/api/posts/${postId}/chat?before=nonsense`, t2)).status === 400, 'a bad "before" value is rejected');
  const t3 = await login(3);
  check((await call('GET', `/api/posts/${postId}/chat?before=${m1[0].id}`, t3)).status === 403, 'a non-member cannot page through the chat');

  const removed = await call('DELETE', `/api/posts/${postId}`, t1); // clean up the test post
  console.log('Delete test post said:', removed.status);
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});