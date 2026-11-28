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

  const u7 = await login(7);
  const settings = (u, body) => call('PUT', '/api/notifications/settings', u.token, body);

  // Start clean: nothing unread from user8, updates seen, user7 and user9 not connected, all kinds on
  await call('DELETE', `/api/connections/${u9.id}`, u7.token);
  await call('POST', `/api/messages/${u8.id}/read`, u9.token);
  await call('POST', '/api/notifications/seen', u9.token, { kind: 'updates' });
  await settings(u9, { message: true, connection_request: true });
  const base = await counts(u9);
  const baseSender = await counts(u8);
  check(['messages', 'connections', 'notifications'].every((k) => typeof base[k] === 'number'), 'counts are numbers');

  try {
    // messages
    await send(u8, u9);
    await send(u8, u9);
    check((await counts(u9)).messages === base.messages + 2, 'two new messages add 2 to the messages badge');
    check((await counts(u8)).messages === baseSender.messages, 'the sender\'s own badge does not change');

    await call('POST', `/api/messages/${u8.id}/read`, u9.token);
    check((await counts(u9)).messages === base.messages, 'opening the chat marks them read');

    // connection requests
    await call('POST', `/api/connections/${u9.id}`, u7.token);
    let c = await counts(u9);
    check(c.connections === base.connections + 1 && c.notifications === base.notifications + 1, 'a request adds 1 to Connections and to Notifications');
    await call('POST', `/api/connections/${u9.id}`, u7.token);
    check((await counts(u9)).connections === base.connections + 1, 'asking twice still counts once');
    await call('POST', '/api/notifications/seen', u9.token, { kind: 'updates' });
    c = await counts(u9);
    check(c.notifications === base.notifications && c.connections === base.connections + 1, 'opening Notifications clears it, the request still waits');

    // settings: a switched-off kind is never stored
    check((await settings(u9, { connection_request: false })).data.connection_request === false, 'a kind can be switched off');
    await call('DELETE', `/api/connections/${u9.id}`, u7.token);
    await call('POST', `/api/connections/${u9.id}`, u7.token);
    check((await counts(u9)).notifications === base.notifications, 'a switched-off kind does not notify');
    await settings(u9, { message: false });
    await send(u8, u9);
    c = await counts(u9);
    check(c.messages === base.messages + 1 && c.notifications === base.notifications, 'messages still count in the inbox when their notification is off');
    await call('POST', `/api/messages/${u8.id}/read`, u9.token);
    check((await settings(u9, { nope: true })).status === 400, 'an unknown setting is rejected');
    check((await settings(u9, { message: 'yes' })).status === 400, 'a setting must be true or false');

    // bad requests
    check((await call('POST', '/api/notifications/seen', u9.token, { kind: 'x' })).status === 400, 'unknown kind is rejected');
    check((await call('POST', '/api/messages/nope/read', u9.token)).status === 400, 'bad user id is rejected');
    check((await call('GET', '/api/notifications')).status === 401, 'notifications needs a login');
  } finally {
    await call('DELETE', `/api/connections/${u9.id}`, u7.token); // remove the test request
    await settings(u9, { message: true, connection_request: true });
  }

  console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
