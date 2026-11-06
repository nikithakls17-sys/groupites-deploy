const Block = require('../models/Block');

// Everyone hidden from `userId`: people they blocked AND people who blocked them,
// so a block works both ways. Returned as strings.
async function hiddenUserIds(userId) {
  const rows = await Block.find({ $or: [{ blocker: userId }, { blocked: userId }] })
    .select('blocker blocked')
    .lean();
  const ids = new Set(rows.map((r) => String(String(r.blocker) === String(userId) ? r.blocked : r.blocker)));
  return [...ids];
}

// Has either of these two people blocked the other?
const isBlockedBetween = (a, b) =>
  Block.exists({
    $or: [
      { blocker: a, blocked: b },
      { blocker: b, blocked: a },
    ],
  }).then(Boolean);

module.exports = { hiddenUserIds, isBlockedBetween };
