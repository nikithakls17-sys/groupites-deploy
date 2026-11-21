// Rebuilds data/universities.json (email domain -> university name) from the public
// university-domains-list dataset: https://github.com/Hipo/university-domains-list
//   node scripts/update-universities.js                  download the latest list
//   node scripts/update-universities.js path/to/world.json   use a file you downloaded
const fs = require('node:fs');
const path = require('node:path');

const SOURCE = 'https://raw.githubusercontent.com/Hipo/university-domains-list/master/world_universities_and_domains.json';
const OUT = path.join(__dirname, '..', 'data', 'universities.json');

async function load(file) {
  if (file) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const res = await fetch(SOURCE, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  return res.json();
}

(async () => {
  const list = await load(process.argv[2]);
  if (!Array.isArray(list)) throw new Error('Unexpected file format');

  const byDomain = {};
  for (const u of list) {
    if (typeof u?.name !== 'string' || !Array.isArray(u.domains)) continue;
    for (const d of u.domains) {
      const domain = String(d).trim().toLowerCase().replace(/^www\./, '');
      // Plain domains only, and the first university listed keeps a shared domain
      if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) && !byDomain[domain]) byDomain[domain] = u.name.trim();
    }
  }
  const sorted = Object.fromEntries(Object.keys(byDomain).sort().map((d) => [d, byDomain[d]]));
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `${JSON.stringify(sorted)}\n`);
  console.log(`Wrote ${Object.keys(sorted).length} university domains to ${path.relative(process.cwd(), OUT)}`);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
