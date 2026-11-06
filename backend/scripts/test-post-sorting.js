// Checks the feed's sort options and that closed posts are hidden. Run with the backend running:
//   node scripts/test-post-sorting.js
const API = process.env.API || 'http://localhost:5000';
const PASSWORD = 'Password123';
const CATEGORY = 'Entertainment';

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

const feed = (token, query = '') =>
  call('GET', `/api/posts?category=${encodeURIComponent(CATEGORY)}${query}`, token);
const ids = (res) => (res.data.posts || []).map((p) => p.id);

(async () => {
  const [t1, t2, t3, t4] = [await login(1), await login(2), await login(3), await login(4)];

  // A (oldest) by user2, B by user3, C (newest) by user4
  const make = async (token, text) =>
    (await call('POST', '/api/posts', token, { category: CATEGORY, text })).data.id;
  const a = await make(t2, 'sort test A');
  const b = await make(t3, 'sort test B');
  const c = await make(t4, 'sort test C');
  check(Boolean(a && b && c), 'three test posts created');

  // A gets 3 interested, B gets 1, C gets 0
  for (const t of [t1, t3, t4]) await call('PUT', `/api/posts/${a}/interested`, t);
  await call('PUT', `/api/posts/${b}/interested`, t1);

  const order = (res) => ids(res).filter((id) => [a, b, c].includes(id));

  check(order(await feed(t1)).join() === [c, b, a].join(), 'Newest: C, B, A');
  check(order(await feed(t1, '&sort=newest')).join() === [c, b, a].join(), 'sort=newest works the same');
  check(
    order(await feed(t1, '&sort=interested')).join() === [a, b, c].join(),
    'Most Interested: A (3), B (1), C (0)'
  );

  const nearest = await feed(t1, '&sort=nearest');
  check(nearest.status === 200, 'Nearest answers');
  const miles = (nearest.data.posts || [])
    .filter((p) => p.mode === 'in-person')
    .map((p) => p.author?.milesAway ?? Infinity);
  check(
    miles.every((m, i) => i === 0 || miles[i - 1] <= m),
    'Nearest: in-person posts get farther away down the list'
  );

  check((await feed(t1, '&sort=banana')).status === 400, 'an unknown sort is refused');

  const page1 = await feed(t1, '&sort=interested');
  if (page1.data.nextCursor) {
    const page2 = await feed(t1, `&sort=interested&cursor=${encodeURIComponent(page1.data.nextCursor)}`);
    check(!ids(page2).some((id) => ids(page1).includes(id)), 'Load more gives different posts');
  } else {
    check(true, 'Load more (skipped: everything fits on one page)');
  }

  // Closing A hides it from every sort
  await call('POST', `/api/posts/${a}/close`, t2);
  for (const sort of ['newest', 'interested', 'nearest']) {
    check(!ids(await feed(t1, `&sort=${sort}`)).includes(a), `a closed post is hidden (${sort})`);
  }

  // Clean up
  await call('DELETE', `/api/posts/${a}`, t2);
  await call('DELETE', `/api/posts/${b}`, t3);
  await call('DELETE', `/api/posts/${c}`, t4);
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});