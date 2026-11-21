// Email domain -> university, from the public university-domains-list dataset
// (data/universities.json, rebuilt with scripts/update-universities.js).
const DOMAINS = require('../data/universities.json');

// "jamie@mail.ucmo.edu" -> { name: "University of Central Missouri", domain: "ucmo.edu" }, or null.
// Subdomains count (mail.ucmo.edu, cs.ucmo.edu), checked from the most specific one up.
function universityForEmail(email) {
  const host = String(email || '').trim().toLowerCase().split('@')[1];
  if (!host) return null;
  const labels = host.split('.');
  for (let i = 0; i < labels.length - 1; i += 1) {
    const domain = labels.slice(i).join('.');
    if (DOMAINS[domain]) return { name: DOMAINS[domain], domain };
  }
  return null;
}

module.exports = { universityForEmail };
