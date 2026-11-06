// Slows down password guessing: too many failed logins for one email, or from one IP,
// blocks further tries for a while. Kept in memory, so a server restart clears it.
const WINDOW_MS = 15 * 60 * 1000; // failures are counted over 15 minutes
const LOCK_MS = 15 * 60 * 1000; // and a lock lasts 15 minutes
const MAX_PER_EMAIL = 5;
const MAX_PER_IP = 20; // higher, since a shared network can have several users

// key -> { failures: [timestamps], lockedUntil }
const records = new Map();

const recent = (rec, now) => rec.failures.filter((t) => now - t < WINDOW_MS);

// Milliseconds until this key may try again, or 0 if it isn't locked
function lockedFor(key, now = Date.now()) {
  const rec = records.get(key);
  return rec && rec.lockedUntil > now ? rec.lockedUntil - now : 0;
}

function addFailure(key, max, now) {
  const rec = records.get(key) || { failures: [], lockedUntil: 0 };
  rec.failures = [...recent(rec, now), now];
  if (rec.failures.length >= max) {
    rec.lockedUntil = now + LOCK_MS;
    rec.failures = [];
  }
  records.set(key, rec);
}

const emailKey = (email) => `email:${email}`;
const ipKey = (ip) => `ip:${ip}`;

// Ms to wait before this email/IP may log in again (0 = go ahead)
function retryAfter(email, ip) {
  return Math.max(lockedFor(emailKey(email)), lockedFor(ipKey(ip)));
}

function recordFailure(email, ip) {
  const now = Date.now();
  addFailure(emailKey(email), MAX_PER_EMAIL, now);
  addFailure(ipKey(ip), MAX_PER_IP, now);
}

// A correct password clears that email's failures (the IP count stays)
function recordSuccess(email) {
  records.delete(emailKey(email));
}

// Drop old entries now and then so the map doesn't grow forever
setInterval(() => {
  const now = Date.now();
  for (const [key, rec] of records) {
    if (rec.lockedUntil <= now && recent(rec, now).length === 0) records.delete(key);
  }
}, WINDOW_MS).unref();

module.exports = { retryAfter, recordFailure, recordSuccess, MAX_PER_EMAIL };
