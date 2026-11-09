// Checks likes, matches and "who liked you". Run with the backend running (from the backend folder):
//   node scripts/test-matches.js
const API = process.env.API || 'http://localhost:5000';
const PASSWORD = 'Password123';

async function call(method, path, token) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function login(n) {
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `user${n}@seed.test`, password: PASSWORD }),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.token) throw new Error(`Login for user${n} failed (${res.status}): ${JSON.stringify(data)}`);
  // the token holds { id }: read it so we know each user's id
  const id = JSON.parse(Buffer.from(data.token.split('.')[1], 'base64url').toString()).id;
  return { token: data.token, id };
}

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed += 1;
};

const idsOf = (res) => (Array.isArray(res.data) ? res.data.map((p) => String(p.id)) : []);

(async () => {
  const [u5, u6, u7] = [await login(5), await login(6), await login(7)];
  const clean = async () => {
    await call('DELETE', `/api/likes/${u6.id}`, u5.token);
    await call('DELETE', `/api/likes/${u5.id}`, u6.token);
    await call('DELETE', `/api/likes/${u6.id}`, u7.token);
  };
  await clean(); // start from nothing, in case an earlier run stopped halfway

  try {
    // user5 likes user6 first: not a match yet
    const first = await call('POST', `/api/likes/${u6.id}`, u5.token);
    check(first.status === 200 && first.data.liked === true, 'user5 can like user6');
    check(first.data.matched === false, 'first like is not a match yet');

    // user6 sees user5 under "who liked you", but not under matches
    check(idsOf(await call('GET', '/api/likes/received', u6.token)).includes(u5.id), 'user6 sees user5 in "who liked you"');
    check(!idsOf(await call('GET', '/api/likes/matches', u6.token)).includes(u5.id), 'user6 has no match with user5 yet');

    // user6 likes back: now it is a match
    const back = await call('POST', `/api/likes/${u5.id}`, u6.token);
    check(back.data.matched === true, 'liking back answers matched: true');

    const m6 = await call('GET', '/api/likes/matches', u6.token);
    const m5 = await call('GET', '/api/likes/matches', u5.token);
    check(idsOf(m6).includes(u5.id) && idsOf(m5).includes(u6.id), 'both users see each other in matches');
    check(
      !idsOf(await call('GET', '/api/likes/received', u6.token)).includes(u5.id),
      'a match leaves "who liked you"'
    );

    // liking again never duplicates anything
    const again = await call('POST', `/api/likes/${u5.id}`, u6.token);
    check(again.data.matched === true, 'liking twice still says matched');
    check(idsOf(await call('GET', '/api/likes/matches', u6.token)).filter((i) => i === u5.id).length === 1, 'a match is listed once');

    // privacy: no email or password in the lists
    const sample = (m6.data || [])[0] || {};
    check(sample.email === undefined && sample.password === undefined, 'lists never include email or password');
    check(typeof sample.name === 'string' && sample.since !== undefined, 'a person has a name and a since date');

    // a third user who liked nobody back: not in anyone's matches
    await call('POST', `/api/likes/${u6.id}`, u7.token);
    check(!idsOf(await call('GET', '/api/likes/matches', u6.token)).includes(u7.id), 'a one-sided like is not a match');
    check(idsOf(await call('GET', '/api/likes/received', u6.token)).includes(u7.id), 'user6 sees user7 in "who liked you"');

    // unliking ends the match
    await call('DELETE', `/api/likes/${u6.id}`, u5.token);
    check(!idsOf(await call('GET', '/api/likes/matches', u6.token)).includes(u5.id), 'unliking ends the match');
    check(idsOf(await call('GET', '/api/likes/received', u5.token)).includes(u6.id), 'the other person moves back to "who liked you"');

    // bad requests
    check((await call('POST', `/api/likes/${u5.id}`, u5.token)).status === 400, 'you cannot like yourself');
    check((await call('GET', '/api/likes/matches')).status === 401, 'matches needs a login');
    check((await call('GET', '/api/likes/received')).status === 401, '"who liked you" needs a login');
  } finally {
    await clean(); // remove the test likes
  }

  console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});