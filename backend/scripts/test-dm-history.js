// Task 4 (direct messages) - paging. Run with the backend running:
//   node scripts/test-dm-history.js
// It leaves 120 test messages between user1 and user2. Clean up afterwards with:
//   docker exec mongo mongosh groupites --quiet --eval 'db.messages.deleteMany({text:/^dm msg /})'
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

  let sendFailures = 0;
  for (let i = 1; i <= TOTAL; i += 1) {
    const fromOne = i % 2 === 1;
    const sent = await call('POST', '/api/messages', fromOne ? t1 : t2, {
      recipientId: fromOne ? id2 : id1,
      text: `dm msg ${i}`,
    });
    if (sent.status !== 201) sendFailures += 1;
  }
  check(sendFailures === 0, 'all 120 test messages were sent');

  // Page 1: the latest 50
  const p1 = await call('GET', `/api/messages/${id1}?limit=50`, t2);
  const m1 = p1.data.messages || [];
  check(m1.length === 50, 'the chat opens with 50 messages');
  check(m1[0]?.text === 'dm msg 71' && m1[49]?.text === 'dm msg 120', 'they are the latest 50, oldest first');
  check(p1.data.hasMore === true, 'hasMore is true while older messages exist');

  // Page 2: 50 older
  const p2 = await call('GET', `/api/messages/${id1}?limit=50&before=${m1[0]._id}`, t2);
  const m2 = p2.data.messages || [];
  check(m2.length === 50 && m2[0]?.text === 'dm msg 21' && m2[49]?.text === 'dm msg 70', 'Load earlier brings msg 21 to 70');
  check(p2.data.hasMore === true, 'hasMore is still true');

  // Page 3: the oldest messages. Other messages between these two users could sit before the test ones.
  const p3 = await call('GET', `/api/messages/${id1}?limit=50&before=${m2[0]._id}`, t2);
  const m3 = p3.data.messages || [];
  console.log(`      page 3 has ${m3.length} messages: first "${m3[0]?.text}", last "${m3[m3.length - 1]?.text}"`);
  check(m3.length >= 20 && m3.slice(-20).every((m, i) => m.text === `dm msg ${i + 1}`), 'the last page ends with msg 1 to msg 20');
  check(p3.data.hasMore === false, 'hasMore is false at the very beginning');

  // Together: all 120 test messages, in order, no duplicates
  const all = [...m3, ...m2, ...m1];
  const tests = all.filter((m) => /^dm msg /.test(m.text));
  console.log(`      ${all.length} messages in total, ${tests.length} of them test messages`);
  check(new Set(all.map((m) => m._id)).size === all.length, 'no message appears twice across the pages');
  check(tests.length === TOTAL, 'all 120 test messages arrived');
  check(tests.every((m, i) => m.text === `dm msg ${i + 1}`), 'all 120 are in the right order');

  // The same conversation seen from the other side, and a stranger
  const fromOne = await call('GET', `/api/messages/${id2}?limit=50`, t1);
  check(fromOne.data.messages?.[49]?.text === 'dm msg 120', 'user1 sees the same latest messages');
  const stranger = await call('GET', `/api/messages/${id1}?limit=50`, t3);
  check(stranger.data.messages?.length === 0, 'a third user sees none of this conversation');

  // Bad input, and the old behaviour still works
  check((await call('GET', `/api/messages/${id1}?limit=50&before=nonsense`, t2)).status === 400, 'a bad "before" value is rejected');
  const legacy = await call('GET', `/api/messages/${id1}`, t2);
  check(Array.isArray(legacy.data) && legacy.data.length >= TOTAL, 'without ?limit the full array still comes back');

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});