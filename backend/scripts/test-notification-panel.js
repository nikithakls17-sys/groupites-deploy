// Task 12 - Notifications panel (backend). Run with the backend running:
//   node scripts/test-notification-panel.js
// Uses the seeded users 1 and 2. It clears their unread messages and likes, and leaves one test message.
// Clean up afterwards with:
//   docker exec mongo mongosh groupites --quiet --eval 'db.messages.deleteMany({text:"panel test msg"})'
const API = process.env.API || 'http://localhost:5000';
const PASSWORD = 'Password123';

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

const idOf = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).id;

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  const t1 = await login(1);
  const t2 = await login(2);
  const t3 = await login(3);
  const id1 = idOf(t1);
  const id2 = idOf(t2);
  const id3 = idOf(t3);
  const t4 = await login(4);
  const id4 = idOf(t4);

  // Start clean: users 1 and 4 not connected, and everything of user1's read
  await call('DELETE', `/api/connections/${id4}`, t1);
  await call('DELETE', `/api/connections/${id1}`, t4);
  await call('POST', '/api/notifications/read-all', t1);

  const post = await call('POST', '/api/posts', t1, { category: 'Entertainment', text: 'Notification panel test post' });
  check(post.status === 201, 'user1 creates a post');
  const postId = post.data.id;

  // Interested
  await call('PUT', `/api/posts/${postId}/interested`, t2);
  await call('PUT', `/api/posts/${postId}/interested`, t3);
  let counts = await call('GET', '/api/notifications', t1);
  check(counts.data.interested === 2, 'the badge counts 2 new interested people');
  let recent = (await call('GET', '/api/notifications/recent', t1)).data.items || [];
  const interested = recent.filter((i) => i.type === 'interested' && i.postId === postId);
  check(interested.length === 2 && interested.every((i) => i.unread), 'the panel lists both as unread "interested" items');
  check(
    interested.some((i) => i.userId === id2) && interested.some((i) => i.userId === id3),
    'each item names the right person'
  );
  check(interested[0]?.category === 'Entertainment' && interested[0]?.snippet.startsWith('Notification panel'), 'each item carries the post category and a snippet');

  // A connection request, then it is accepted
  await call('POST', `/api/connections/${id1}`, t4);
  recent = (await call('GET', '/api/notifications/recent', t1)).data.items || [];
  check(recent.some((i) => i.type === 'connection_request' && i.userId === id4 && i.unread), 'a request from user4 shows as an unread "connection_request"');
  check((await call('GET', '/api/notifications', t1)).data.connections >= 1, 'the Connections badge counts the waiting request');
  await call('POST', `/api/connections/${id4}/accept`, t1);
  const recent4 = (await call('GET', '/api/notifications/recent', t4)).data.items || [];
  check(recent4.some((i) => i.type === 'connection_accepted' && i.userId === id1), 'user4 is told user1 accepted');

  // A message
  await call('POST', '/api/messages', t2, { recipientId: id1, text: 'panel test msg' });
  recent = (await call('GET', '/api/notifications/recent', t1)).data.items || [];
  const msg = recent.find((i) => i.type === 'message' && i.userId === id2);
  check(msg && msg.text === 'panel test msg' && msg.count >= 1, 'an unread message shows up with its text');
  check(recent.every((i, n) => n === 0 || new Date(recent[n - 1].createdAt) >= new Date(i.createdAt)), 'the items are newest first');

  // Opening an "interested" item clears just that badge
  check((await call('POST', '/api/notifications/seen', t1, { kind: 'interested' })).status === 200, 'seen/interested is accepted');
  counts = await call('GET', '/api/notifications', t1);
  check(counts.data.interested === 0, 'the interested badge is cleared');
  check((await call('POST', '/api/notifications/seen', t1, { kind: 'nope' })).status === 400, 'an unknown kind is rejected');

  // Mark all as read
  check((await call('POST', '/api/notifications/read-all', t1)).status === 200, 'read-all is accepted');
  counts = await call('GET', '/api/notifications', t1);
  check(
    counts.data.messages === 0 && counts.data.notifications === 0 && counts.data.interested === 0,
    'every side-menu badge is 0 after "Mark all as read"'
  );
  recent = (await call('GET', '/api/notifications/recent', t1)).data.items || [];
  check(!recent.some((i) => i.type === 'message'), 'read messages leave the panel');
  check(recent.every((i) => i.unread === false), 'everything left in the panel is marked as read');

  // Needs a login
  check((await call('GET', '/api/notifications/recent')).status === 401, 'the panel needs a login');
  check((await call('POST', '/api/notifications/read-all')).status === 401, 'read-all needs a login');

  // Clean up the post (its Interested rows go with it) and the test connection
  await call('DELETE', `/api/posts/${postId}`, t1);
  await call('DELETE', `/api/connections/${id4}`, t1);

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

