// Checks the unread counts behind the side-menu badges. Run with the backend running (from the backend folder):
//   node scripts/test-notifications.js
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
  const id = JSON.parse(Buffer.from(data.token.split('.')[1], 'base64url').toString()).id;
  return { token: data.token, id };
}

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed += 1;
};

(async () => {
  const [u8, u9] = [await login(8), await login(9)];
  const counts = async (u) => (await call('GET', '/api/notifications', u.token)).data;
  const send = (from, to) =>
    call('POST', '/api/messages', from.token, { recipientId: to.id, text: 'notification test' });

  // Start clean: nothing unread from user8, matches already seen, no old like
  await call('DELETE', `/api/likes/${u9.id}`, u8.token);
  await call('POST', `/api/messages/${u8.id}/read`, u9.token);
  await call('POST', '/api/notifications/seen', u9.token, { kind: 'matches' });
  const base = await counts(u9);
  const baseSender = await counts(u8);
  check(typeof base.messages === 'number' && typeof base.matches === 'number', 'counts are numbers');

  try {
    // messages
    await send(u8, u9);
    await send(u8, u9);
    check((await counts(u9)).messages === base.messages + 2, 'two new messages add 2 to the messages badge');
    check((await counts(u8)).messages === baseSender.messages, 'the sender\'s own badge does not change');

    await call('POST', `/api/messages/${u8.id}/read`, u9.token);
    check((await counts(u9)).messages === base.messages, 'opening the chat marks them read');

    // matches / likes
    await call('POST', `/api/likes/${u9.id}`, u8.token);
    check((await counts(u9)).matches === base.matches + 1, 'a new like adds 1 to the matches badge');

    await call('POST', `/api/likes/${u9.id}`, u8.token);
    check((await counts(u9)).matches === base.matches + 1, 'liking twice still counts once');

    await call('POST', '/api/notifications/seen', u9.token, { kind: 'matches' });
    check((await counts(u9)).matches === 0, 'opening Matches clears the matches badge');

    // bad requests
    check((await call('POST', '/api/notifications/seen', u9.token, { kind: 'x' })).status === 400, 'unknown kind is rejected');
    check((await call('POST', '/api/messages/nope/read', u9.token)).status === 400, 'bad user id is rejected');
    check((await call('GET', '/api/notifications')).status === 401, 'notifications needs a login');
  } finally {
    await call('DELETE', `/api/likes/${u9.id}`, u8.token); // remove the test like
  }

  console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
