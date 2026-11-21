// Email domain -> university, from the public university-domains-list dataset
// (data/universities.json, rebuilt with scripts/update-universities.js).
const DOMAINS = require('../data/universities.json');

const ALL_DOMAINS = Object.keys(DOMAINS);
const hostOf = (email) => String(email || '').trim().toLowerCase().split('@')[1] || '';

// "jamie@mail.ucmo.edu" -> { name: "University of Central Missouri", domain: "ucmo.edu" }, or null.
// Subdomains count (mail.ucmo.edu, cs.ucmo.edu), checked from the most specific one up.
function universityForEmail(email) {
  const host = hostOf(email);
  if (!host) return null;
  const labels = host.split('.');
  for (let i = 0; i < labels.length - 1; i += 1) {
    const domain = labels.slice(i).join('.');
    if (DOMAINS[domain]) return { name: DOMAINS[domain], domain };
  }
  return null;
}

// Edit distance where swapping two neighbouring letters counts as one change
// (Damerau-Levenshtein, restricted): umco -> ucmo is 1, unco -> ucmo is 1. Gives up above `max`.
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      row.push(v);
      best = Math.min(best, v);
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = row;
  }
  return prev[b.length];
}

const isSwap = (a, b) => {
  if (a.length !== b.length) return false;
  const diff = [...a].map((c, i) => (c === b[i] ? -1 : i)).filter((i) => i >= 0);
  return diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]];
};

// "nxa24680@umco.edu" -> ["nxa24680@ucmo.edu", ...]: university emails it probably should have been.
// Only for domains that aren't universities already. One typo (two for longer names), same ending
// (.edu, .ac.uk ...). Best first: swapped letters, then same length, then fewer changes.
function suggestUniversityEmails(email, limit = 3) {
  const [user, host] = String(email || '').trim().toLowerCase().split('@');
  if (!user || !host || !host.includes('.') || universityForEmail(email)) return [];
  const name = host.slice(0, host.indexOf('.'));
  const ending = host.slice(host.indexOf('.'));
  const max = name.length >= 6 ? 2 : 1;
  return ALL_DOMAINS.filter((d) => d.endsWith(ending) && d.slice(0, -ending.length).indexOf('.') === -1)
    .map((d) => ({ d, n: distance(name, d.slice(0, -ending.length), max), swap: isSwap(name, d.slice(0, -ending.length)) }))
    .filter((c) => c.n <= max)
    .sort((x, y) => x.n - y.n || Number(y.swap) - Number(x.swap) || Math.abs(x.d.length - host.length) - Math.abs(y.d.length - host.length))
    .slice(0, limit)
    .map((c) => `${user}@${c.d}`);
}

module.exports = { universityForEmail, suggestUniversityEmails };
