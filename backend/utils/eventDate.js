// The optional "When" of a post (an event or meet-up time), sent as an ISO date string.
// Used by date-range search, Surprise Me and "soonest first" in the At Your University feed.
const GRACE_MS = 60 * 60 * 1000; // a time up to an hour ago still counts (clock differences, typing slowly)
const MAX_AHEAD_MS = 2 * 365 * 24 * 60 * 60 * 1000; // at most two years ahead

// -> { value: Date | null } or { error }. Empty means "no date".
// previous: the post's current date when editing (keeping an old date unchanged is fine)
function readEventDate(raw, previous = null) {
  if (raw === undefined || raw === null || raw === '') return { value: null };
  const date = new Date(raw);
  if (typeof raw !== 'string' || Number.isNaN(date.getTime())) return { error: 'Enter a valid date and time' };
  if (previous && new Date(previous).getTime() === date.getTime()) return { value: date };
  if (date.getTime() < Date.now() - GRACE_MS) return { error: "The date can't be in the past" };
  if (date.getTime() > Date.now() + MAX_AHEAD_MS) return { error: 'The date can be at most two years ahead' };
  return { value: date };
}

module.exports = { readEventDate };
