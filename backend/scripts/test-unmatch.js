// Task 13 - Unmatch. Run with the backend running:
//   node scripts/test-unmatch.js
// Uses the seeded users 1, 2 and 3. It leaves no likes behind.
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
const has = (list, id) => (Array.isArray(list) ? list : []).some((p) => String(p.id) === String(id));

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

  const clearLikes = async () => {
    await call('DELETE', `/api/likes/${id2}`, t1);
    await call('DELETE', `/api/likes/${id1}`, t2);
  };
  await clearLikes(); // start clean

  // Make a match
  await call('POST', `/api/likes/${id2}`, t1);
  await call('POST', `/api/likes/${id1}`, t2);
  check(has((await call('GET', '/api/likes/matches', t1)).data, id2), 'user1 sees user2 in Matches');
  check(has((await call('GET', '/api/likes/matches', t2)).data, id1), 'user2 sees user1 in Matches');

  // Only a current match can be removed
  check((await call('POST', `/api/likes/${id1}/unmatch`, t3)).status === 404, 'unmatching someone you are not matched with is refused');
  check((await call('POST', '/api/likes/not-an-id/unmatch', t1)).status === 400, 'a bad user id is rejected');
  check((await call('POST', `/api/likes/${id2}/unmatch`)).status === 401, 'unmatch needs a login');

  // Unmatch
  const done = await call('POST', `/api/likes/${id2}/unmatch`, t1);
  check(done.status === 200 && done.data.unmatched === true, 'user1 unmatches user2');
  check(!has((await call('GET', '/api/likes/matches', t1)).data, id2), 'user2 is gone from user1\'s Matches');
  check(!has((await call('GET', '/api/likes/matches', t2)).data, id1), 'user1 is gone from user2\'s Matches');
  check(!has((await call('GET', '/api/likes/received', t1)).data, id2), 'user2 is not left in user1\'s "Who liked you"');
  check(!has((await call('GET', '/api/likes/received', t2)).data, id1), 'user1 is not left in user2\'s "Who liked you"');
  const liked1 = (await call('GET', '/api/likes', t1)).data;
  check(Array.isArray(liked1) && !liked1.includes(id2), 'user1 no longer likes user2');

  // The Notifications panel forgets them too
  const recent1 = ((await call('GET', '/api/notifications/recent', t1)).data.items || []).filter((i) => i.userId === id2);
  check(!recent1.some((i) => i.type === 'like' || i.type === 'match'), 'the notifications panel has no like or match from user2 any more');

  // A second unmatch has nothing left to remove
  check((await call('POST', `/api/likes/${id2}/unmatch`, t1)).status === 404, 'unmatching twice is refused');

  // Starting over: one like is not a match again
  await call('POST', `/api/likes/${id2}`, t1);
  check(!has((await call('GET', '/api/likes/matches', t1)).data, id2), 'liking again does not match straight away');
  check(has((await call('GET', '/api/likes/received', t2)).data, id1), 'user2 sees user1 under "Who liked you" again');

  await clearLikes(); // leave nothing behind
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});


