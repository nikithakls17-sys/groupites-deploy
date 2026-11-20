// Task 3 - Leave chat and closed-post chats. Run with the backend running:
//   node scripts/test-leave-closed.js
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

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  const t1 = await login(1); // the poster
  const t2 = await login(2); // interested
  const t3 = await login(3); // interested, then leaves

  const post = await call('POST', '/api/posts', t1, { category: 'Entertainment', text: 'Leave and closed test post' });
  check(post.status === 201, 'user1 creates a post');
  const postId = post.data.id;

  await call('PUT', `/api/posts/${postId}/interested`, t2);
  await call('PUT', `/api/posts/${postId}/interested`, t3);
  await call('POST', `/api/posts/${postId}/chat`, t1, { text: 'hello before closing' });

  // The chat tells the frontend who is who
  const asPoster = await call('GET', `/api/posts/${postId}/chat`, t1);
  const asGuest = await call('GET', `/api/posts/${postId}/chat`, t2);
  check(asPoster.data.isAuthor === true, 'the poster is marked as the author');
  check(asGuest.data.isAuthor === false, 'an interested user is not marked as the author');
  check(asGuest.data.closed === false, 'an open post reports closed = false');

  // Leaving
  const left = await call('DELETE', `/api/posts/${postId}/interested`, t3);
  check(left.status === 200 && left.data.mine === false, 'user3 leaves (Interested removed)');
  check((await call('GET', `/api/posts/${postId}/chat`, t3)).status === 403, 'user3 can no longer open the chat');
  check(
    (await call('POST', `/api/posts/${postId}/chat`, t3, { text: 'sneaky' })).status === 403,
    'user3 can no longer send messages'
  );

  // Closing
  check((await call('POST', `/api/posts/${postId}/close`, t1)).status === 200, 'user1 closes the post');
  const closedView = await call('GET', `/api/posts/${postId}/chat`, t2);
  check(closedView.data.closed === true, 'the chat reports closed = true after closing');
  check(closedView.data.messages?.length === 1, 'the old messages can still be read');
  const guestSend = await call('POST', `/api/posts/${postId}/chat`, t2, { text: 'too late' });
  check(guestSend.status === 403, 'an interested user cannot send on a closed post');
  const posterSend = await call('POST', `/api/posts/${postId}/chat`, t1, { text: 'too late too' });
  check(posterSend.status === 403, 'the poster cannot send on a closed post either');

  // Leaving a closed chat still works
  const leaveClosed = await call('DELETE', `/api/posts/${postId}/interested`, t2);
  check(leaveClosed.status === 200, 'user2 can still leave a closed chat');

  const removed = await call('DELETE', `/api/posts/${postId}`, t1); // clean up the test post
  console.log('Delete test post said:', removed.status);
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});