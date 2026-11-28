// Task: Input validation + sanitizing. Run with the backend running (and npm run seed):
//   node scripts/test-validation.js
// Every create/update route rejects bad input with a clear 400, a <script> tag is saved as plain
// text, and {"$gt": ""} can't be used to log in.
const API = process.env.API || 'http://localhost:5000';
const PASSWORD = 'Password123';
const FAKE_ID = '000000000000000000000000';

async function call(method, path, token, body, raw) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};
// A clear 400: status 400 with a readable message
const is400 = (r) => r.status === 400 && typeof r.data.message === 'string' && r.data.message.length > 3;

async function login(n) {
  const { data } = await call('POST', '/api/auth/login', null, { email: `user${n}@seed.test`, password: PASSWORD });
  if (!data.token) throw new Error(`Login for user${n} failed`);
  return data.token;
}

(async () => {
  // --- NoSQL injection on login ---
  for (const [label, body] of [
    ['{"$gt":""} as the email', { email: { $gt: '' }, password: PASSWORD }],
    ['{"$gt":""} as the password', { email: 'user1@seed.test', password: { $gt: '' } }],
    ['{"$gt":""} as both', { email: { $gt: '' }, password: { $gt: '' } }],
    ['{"$ne":null} as the password', { email: 'user1@seed.test', password: { $ne: null } }],
  ]) {
    const r = await call('POST', '/api/auth/login', null, body);
    check(r.status === 400 && !r.data.token, `login with ${label} fails with 400 (got ${r.status})`);
  }
  const ok = await call('POST', '/api/auth/login', null, { email: 'user1@seed.test', password: PASSWORD });
  check(Boolean(ok.data.token), 'a normal login still works');

  // --- Sign-up ---
  const fresh = `validation-${Date.now()}@example.com`;
  check(is400(await call('POST', '/api/auth/signup', null, { email: 'not-an-email', password: PASSWORD })), 'signup: a bad email is rejected');
  check(is400(await call('POST', '/api/auth/signup', null, { email: { $gt: '' }, password: PASSWORD })), 'signup: an object as the email is rejected');
  const weak = await call('POST', '/api/auth/signup', null, { email: fresh, password: 'password' });
  check(is400(weak) && /capital letter/.test(weak.data.message), 'signup: a weak password is rejected with the rule');
  const errs = weak.data.errors || [];
  check(errs[0]?.field === 'password', '400 replies say which field is wrong');

  const t1 = await login(1);

  // --- Posts ---
  check(is400(await call('POST', '/api/posts', t1, { category: 'Entertainment', text: { $gt: '' } })), 'create post: text as an object is rejected');
  check(is400(await call('POST', '/api/posts', t1, { category: ['Entertainment'], text: 'hi' })), 'create post: a list as the category is rejected');
  check(is400(await call('POST', '/api/posts', t1, { category: 'Entertainment', text: 'hi', images: 'x' })), 'create post: pictures that are not a list are rejected');
  check(is400(await call('POST', '/api/posts', t1, { category: 'Entertainment', text: 'x'.repeat(2001) })), 'create post: text over 2000 characters is rejected');
  check(is400(await call('POST', '/api/posts', t1, { category: 'Entertainment', text: 'hi', peopleNeededMin: 'lots' })), 'create post: people needed must be a number');
  check(is400(await call('POST', '/api/posts', t1, { category: 'Entertainment', text: 'hi', peopleNeededMin: { $gt: 1 } })), 'create post: people needed as an object is rejected');
  const bad = await call('POST', '/api/posts', t1, null, '{"category": "Ent');
  check(is400(bad), 'create post: broken JSON is a clear 400 (JSON reply, not an error page)');

  // <script> is saved as text, exactly as typed
  const script = '<script>alert("hi")</script> Board games tonight?';
  const created = await call('POST', '/api/posts', t1, { category: 'Entertainment', text: script });
  check(created.status === 201 && created.data.text === script, 'a <script> tag is saved as plain text, unchanged');
  const postId = created.data.id;
  if (postId) {
    const back = await call('GET', `/api/posts/${postId}`, t1);
    check(back.data.text === script || back.data.post?.text === script, '...and comes back as the same text (React shows it, never runs it)');

    check(is400(await call('PUT', `/api/posts/${postId}`, t1, { text: ['a'] })), 'edit post: text as a list is rejected');
    check(is400(await call('PUT', '/api/posts/not-an-id', t1, { text: 'hi' })), 'edit post: a bad post id is rejected');
    check(is400(await call('PUT', `/api/posts/${postId}/reaction`, t1, { kind: { $ne: 'x' } })), 'reaction: an object as the kind is rejected');
    check(is400(await call('POST', `/api/posts/${postId}/comments`, t1, { text: '   ' })), 'comment: an empty comment is rejected');
    check(is400(await call('POST', `/api/posts/${postId}/comments`, t1, { text: 'x'.repeat(1001) })), 'comment: over 1000 characters is rejected');
    check(is400(await call('POST', `/api/posts/${postId}/chat`, t1, { text: 42 })), 'group chat: a number as the message is rejected');
    check(is400(await call('PUT', '/api/posts/nope/interested', t1)), 'interested: a bad post id is rejected');
    await call('DELETE', `/api/posts/${postId}`, t1);
  }

  // --- Profile ---
  check(is400(await call('PUT', '/api/users/me', t1, { name: { $gt: '' } })), 'profile: a name that is not text is rejected');
  check(is400(await call('PUT', '/api/users/me', t1, { name: 'Jamie Rivera', bio: 'x'.repeat(1001) })), 'profile: a very long bio is rejected');
  check(is400(await call('PUT', '/api/users/me', t1, { name: 'Jamie Rivera', lat: 'north' })), 'profile: a bad location is rejected');
  check(is400(await call('PUT', '/api/users/me/categories', t1, { categories: 'Tech' })), 'categories must be a list');
  check(is400(await call('PUT', '/api/users/me/theme', t1, { theme: { $ne: '' } })), 'theme must be text');

  // --- Messages, people, tags, certifications ---
  check(is400(await call('POST', '/api/messages', t1, { recipientId: 'abc', text: 'hi' })), 'message: a bad recipient id is rejected');
  check(is400(await call('POST', '/api/messages', t1, { recipientId: FAKE_ID, text: { $gt: '' } })), 'message: text as an object is rejected');
  check(is400(await call('POST', '/api/reports/not-an-id', t1, { reason: 'spam' })), 'report: a bad user id is rejected');
  check(is400(await call('POST', `/api/reports/${FAKE_ID}`, t1, { reason: ['spam'] })), 'report: a list as the reason is rejected');
  check(is400(await call('POST', '/api/blocks/xyz', t1)), 'block: a bad user id is rejected');
  check(is400(await call('POST', '/api/connections/xyz', t1)), 'connect: a bad user id is rejected');
  check(is400(await call('POST', '/api/tags/mine', t1, { text: { $regex: '.*' } })), 'add skill: an object is rejected');
  check(is400(await call('POST', '/api/tags/mine', t1, { text: 'x'.repeat(41) })), 'add skill: over 40 characters is rejected');
  check(is400(await call('POST', '/api/certifications', t1, { name: 'AWS', issuer: { $gt: '' } })), 'certification: an object as the issuer is rejected');
  check(is400(await call('PUT', '/api/certifications/nope', t1, { name: 'AWS', issuer: 'Amazon' })), 'certification: a bad id is rejected');
  check(is400(await call('POST', '/api/notifications/seen', t1, { kind: ['messages'] })), 'notifications: a list as the kind is rejected');

  // --- Operators are stripped from bodies ---
  const sneaky = await call('PUT', '/api/users/me/theme', t1, { theme: 'x', $where: 'sleep(1000)' });
  check(sneaky.status !== 500, 'a body with a "$where" key is cleaned, not a crash');

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
