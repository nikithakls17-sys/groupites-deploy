// Safety labels: "Verified student" / "Not verified" on posts, profiles, cards and chats, and the
// meet-safely line on in-person posts, highlighted when the poster isn't verified.
// Run with the backend running:
//   node scripts/test-safety-labels.js
const fs = require('node:fs');
const path = require('node:path');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};
async function call(method, url, token, body) {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
async function login(n) {
  const { data } = await call('POST', '/api/auth/login', null, { email: `user${n}@seed.test`, password: 'Password123' });
  return { token: data.token, id: JSON.parse(Buffer.from(data.token.split('.')[1], 'base64url').toString()).id };
}

(async () => {
  const taylor = await login(13); // verified
  const jordan = await login(14); // not verified

  // --- The data behind the labels ---
  const convos = await call('GET', '/api/messages/conversations', taylor.token);
  const withJordan = (convos.data || []).find((c) => String(c.userId) === jordan.id);
  check(withJordan && withJordan.verified === false, 'the conversation list says whether each person is verified');
  const groups = await call('GET', '/api/messages/groups', taylor.token);
  const hack = (groups.data || []).find((g) => /Hackathon/.test(g.title));
  const chat = hack ? await call('GET', `/api/posts/${hack.postId}/chat`, taylor.token) : { data: {} };
  const senders = (chat.data.messages || []).map((m) => m.sender).filter(Boolean);
  check(senders.length > 0 && senders.every((s) => typeof s.verified === 'boolean'), 'group chat messages say whether each sender is verified');
  check(senders.some((s) => s.verified) && senders.some((s) => !s.verified), 'both verified and not verified senders are labelled');
  check((await call('GET', `/api/users/${jordan.id}`, taylor.token)).data.verified === false, 'profiles say whether someone is verified');
  const feed = await call('GET', '/api/posts?category=Music', taylor.token);
  const posts = feed.data.posts || feed.data;
  check(Array.isArray(posts) && posts.every((p) => typeof p.author?.verified === 'boolean'), 'posts say whether the author is verified');

  // --- Where the labels show ---
  const chatWindow = read('components/ChatWindow.jsx');
  check(/<VerifiedBadge verified=\{verified\} showUnverified/.test(chatWindow), 'direct chats: "Verified student" / "Not verified" in the header');
  check(/api\/users\/\$\{otherUser\.id\}/.test(chatWindow), 'the chat looks it up when it was opened without it');
  check(/<VerifiedBadge verified=\{c\.verified\} compact showUnverified/.test(read('pages/Messages.jsx')), 'the chat list labels each person');
  check(/<VerifiedBadge verified=\{m\.sender\.verified\} compact showUnverified/.test(read('components/GroupChat.jsx')), 'group chats label each sender');
  check(/<VerifiedBadge verified=\{author\.verified\}( demo=\{[^}]+\})? showUnverified/.test(read('pages/Feed.jsx')), 'posts label the author');
  check(/<VerifiedBadge verified=\{user\.verified\}( demo=\{[^}]+\})? showUnverified/.test(read('pages/UserProfile.jsx')), 'profiles label the person');
  check(/<VerifiedBadge verified=\{person\.verified\}( demo=\{[^}]+\})? showUnverified/.test(read('pages/Find.jsx')), 'people cards in Find label the person');
  check(/VerifiedBadge verified=\{item\.verified \?\? item\.author\?\.verified\}( demo=\{.+?\})? showUnverified/.test(read('components/LivingMap.jsx')), 'map cards label the poster');

  // --- Meet safely, highlighted for unverified posters ---
  const meet = read('components/MeetSafely.jsx');
  check(/authorVerified = true/.test(meet) && /data-highlight=\{careful \? 'unverified'/.test(meet), 'the meet-safely line has a highlighted version');
  check(/Not a verified student:/.test(meet) && /bg-danger-soft/.test(meet) && /ShieldAlert/.test(meet), 'it says "Not a verified student: take extra care" in a warning colour');
  check(/authorVerified=\{Boolean\(author\.verified\)\}/.test(read('pages/Feed.jsx')), 'posts pass whether the poster is verified');
  const feedSrc = read('pages/Feed.jsx');
  const reminderAt = feedSrc.indexOf('<MeetSafelyReminder');
  check(/!isOnline && !isMine && author/.test(feedSrc.slice(Math.max(0, reminderAt - 300), reminderAt)), 'the line shows on in-person posts');

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
