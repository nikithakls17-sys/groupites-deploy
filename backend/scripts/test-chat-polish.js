// Checks the conversation list: unread counts and pictures. Run with the backend running (from the backend folder):
//   node scripts/test-chat-polish.js
const API = process.env.API || 'http://localhost:5000';
const PASSWORD = 'Password123';
const TEXT = 'chat polish test';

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
  const [u10, u11] = [await login(10), await login(11)];
  const send = (from, to) => call('POST', '/api/messages', from.token, { recipientId: to.id, text: TEXT });
  // my conversation with the other person
  const entry = async (me, other) =>
    ((await call('GET', '/api/messages/conversations', me.token)).data || []).find((c) => String(c.userId) === other.id);

  // Start clean: everything between them is read
  await call('POST', `/api/messages/${u10.id}/read`, u11.token);
  await call('POST', `/api/messages/${u11.id}/read`, u10.token);

  await send(u10, u11);
  await send(u10, u11);

  const e11 = await entry(u11, u10);
  check(Boolean(e11), 'user11 has a conversation with user10');
  check(e11?.unread === 2, 'it shows 2 unread');
  check(e11?.lastMessage === TEXT, 'it shows the last message');
  check(e11 && 'avatar' in e11, 'it includes the picture (avatar) field');
  check(e11?.email === undefined && e11?.password === undefined, 'it never includes email or password');
  check((await entry(u10, u11))?.unread === 0, 'the sender has 0 unread (their own messages are never unread)');

  await call('POST', `/api/messages/${u10.id}/read`, u11.token);
  check((await entry(u11, u10))?.unread === 0, 'opening the chat sets unread back to 0');

  await send(u11, u10);
  check((await entry(u10, u11))?.unread === 1, 'a reply shows 1 unread for the other person');
  check((await entry(u11, u10))?.unread === 0, 'and 0 for the person who replied');

  check((await call('GET', '/api/messages/conversations')).status === 401, 'conversations needs a login');

  // leave nothing unread behind
  await call('POST', `/api/messages/${u10.id}/read`, u11.token);
  await call('POST', `/api/messages/${u11.id}/read`, u10.token);

  console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
