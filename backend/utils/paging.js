const mongoose = require('mongoose');

// "Load more" paging, newest first (sort { createdAt: -1, _id: -1 }). The cursor is where the
// next page starts: the last post's time and id. Posts added or deleted in the meantime can't
// shift the pages, as they could with "skip the first 10".
const toCursor = (post) => `${post.createdAt.toISOString()}_${post._id}`;

// The cursor from a query string, or null if it isn't one
function parseCursor(value) {
  const [time, id] = String(value).split('_');
  const date = new Date(time);
  return mongoose.isValidObjectId(id) && !Number.isNaN(date.getTime()) ? { date, id } : null;
}

// Query conditions for the posts that come after `cursor`
const olderThan = (cursor) => ({
  $or: [{ createdAt: { $lt: cursor.date } }, { createdAt: cursor.date, _id: { $lt: cursor.id } }],
});

module.exports = { toCursor, parseCursor, olderThan };
