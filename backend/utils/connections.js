// Connections between people (professional, for activities and projects), who may message whom,
// and "People you may want to know".
const Connection = require('../models/Connection');
const User = require('../models/User');
const { chatPostIdsOf } = require('./groupChat');
const { hiddenUserIds } = require('./blocks');
const { hasCoords, milesBetween } = require('./distance');

const same = (a, b) => String(a) === String(b);
const norm = (s) => String(s || '').trim().toLowerCase();

// 'none' | 'connected' | 'sent' (I asked, waiting) | 'received' (they asked me)
async function connectionStatus(me, other) {
  const row = await Connection.findOne({ pair: Connection.pairKey(me, other) }).lean();
  if (!row) return 'none';
  if (row.status === 'accepted') return 'connected';
  return same(row.requester, me) ? 'sent' : 'received';
}

const areConnected = async (a, b) => Boolean(await Connection.exists({ pair: Connection.pairKey(a, b), status: 'accepted' }));

// Ids (strings) of everyone this person is connected with
async function connectionIdsOf(userId) {
  const rows = await Connection.find({ status: 'accepted', $or: [{ requester: userId }, { recipient: userId }] })
    .select('requester recipient')
    .lean();
  return rows.map((r) => String(same(r.requester, userId) ? r.recipient : r.requester));
}

// Both in the same post's group chat (the poster or pressed Interested)?
async function shareGroupChat(a, b) {
  const [mine, theirs] = await Promise.all([chatPostIdsOf(a), chatPostIdsOf(b)]);
  const set = new Set(mine);
  return theirs.some((id) => set.has(id));
}

// Direct messages: only connections, or people who share a post's group chat
const canMessage = async (a, b) => (await areConnected(a, b)) || shareGroupChat(a, b);

const SUGGESTION_COUNT = 10;
const NEAR_MILES = 50;
const CANDIDATE_POOL = 500;

// "People you may want to know": up to 10 people ranked by shared skill tags, then the same
// university, then distance. Each comes with why. Leaves out me, blocked people (either way),
// connections, pending requests and anyone I pressed "Not now" on. Someone needs at least one
// thing in common (a shared tag, my university, or within 50 miles) to be suggested.
async function suggestionsFor(userId) {
  const me = await User.findById(userId).select('interests university lat lng city state hiddenSuggestions').lean();
  if (!me) return [];
  const [hidden, rows] = await Promise.all([
    hiddenUserIds(userId),
    Connection.find({ $or: [{ requester: userId }, { recipient: userId }] }).select('requester recipient').lean(),
  ]);
  const exclude = new Set([String(userId), ...hidden, ...(me.hiddenSuggestions || []).map(String)]);
  rows.forEach((r) => exclude.add(String(same(r.requester, userId) ? r.recipient : r.requester)));

  const myTags = new Map((me.interests || []).map((t) => [norm(t), t]));
  const myUni = norm(me.university);
  const candidates = await User.find({
    _id: { $nin: [...exclude] },
    name: { $ne: '' },
    demo: { $ne: true }, // example accounts can't be connected with
    $or: [
      // Skills are compared ignoring capitals ("Pottery" = "pottery")
      ...(myTags.size ? [{ interests: { $in: [...myTags.keys()].map((t) => new RegExp(`^${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')) } }] : []),
      ...(myUni ? [{ university: new RegExp(`^${me.university.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }] : []),
      ...(hasCoords(me) ? [{ lat: { $gte: me.lat - 1, $lte: me.lat + 1 }, lng: { $gte: me.lng - 1.3, $lte: me.lng + 1.3 } }] : []),
    ],
  })
    .select('name avatar interests university city state lat lng verified figure')
    .limit(CANDIDATE_POOL)
    .lean();
  if (!candidates.length && !myTags.size && !myUni && !hasCoords(me)) return [];

  const scored = candidates
    .map((u) => {
      const shared = (u.interests || []).filter((t) => myTags.has(norm(t)));
      const sameUni = Boolean(myUni) && norm(u.university) === myUni;
      const miles = hasCoords(me) && hasCoords(u) ? milesBetween(me, u) : null;
      return { u, shared, sameUni, miles };
    })
    .filter((s) => s.shared.length > 0 || s.sameUni || (s.miles !== null && s.miles <= NEAR_MILES))
    .sort(
      (a, b) =>
        b.shared.length - a.shared.length ||
        Number(b.sameUni) - Number(a.sameUni) ||
        (a.miles ?? Infinity) - (b.miles ?? Infinity)
    )
    .slice(0, SUGGESTION_COUNT);

  return scored.map(({ u, shared, sameUni, miles }) => {
    let why;
    if (shared.length) why = `${shared.length} shared skill${shared.length === 1 ? '' : 's'}: ${shared.slice(0, 3).join(', ')}${shared.length > 3 ? '…' : ''}`;
    else if (sameUni) why = `Also at ${u.university}`;
    else why = `${Math.round(miles)} mi away${u.city ? ` in ${u.city}` : ''}`;
    return {
      id: u._id,
      name: u.name,
      avatar: u.avatar,
      figure: u.figure || null,
      verified: Boolean(u.verified), demo: Boolean(u.demo),
      place: [u.city, u.state].filter(Boolean).join(', '),
      university: u.university || '',
      why,
      sharedSkills: shared,
    };
  });
}

// Likes and matches were replaced by connections: every old mutual like (a match) becomes an
// accepted connection, dated when the second like happened. Safe to run again (start-up does).
// The old "likes" collection is only read, never changed. -> how many connections were added
async function convertMatches() {
  const likes = Connection.db.collection('likes');
  const rows = await likes.find({}, { projection: { liker: 1, liked: 1, createdAt: 1 } }).toArray();
  if (!rows.length) return 0;
  const byPair = new Map();
  for (const r of rows) {
    if (!r.liker || !r.liked) continue;
    const key = Connection.pairKey(r.liker, r.liked);
    const entry = byPair.get(key) || { from: new Set(), last: null, first: r };
    entry.from.add(String(r.liker));
    if (!entry.last || r.createdAt > entry.last) entry.last = r.createdAt;
    byPair.set(key, entry);
  }
  const mutual = [...byPair.entries()].filter(([, e]) => e.from.size === 2);
  if (!mutual.length) return 0;
  const result = await Connection.bulkWrite(
    mutual.map(([pair, e]) => ({
      updateOne: {
        filter: { pair },
        update: {
          $setOnInsert: { pair, requester: e.first.liker, recipient: e.first.liked, status: 'accepted', acceptedAt: e.last || new Date() },
        },
        upsert: true,
      },
    }))
  );
  return result.upsertedCount;
}

module.exports = { convertMatches, connectionStatus, areConnected, connectionIdsOf, shareGroupChat, canMessage, suggestionsFor };
