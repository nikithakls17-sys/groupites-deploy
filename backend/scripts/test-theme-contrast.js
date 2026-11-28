// Themes stay comfortable to read for a long time: every theme, light and dark, is checked from
// frontend/src/index.css. Text on the page is readable but not glaring (7:1 to 15:1), muted text,
// buttons, highlights and errors are at least 4.5:1, and the menu text at least 7:1.
//   node scripts/test-theme-contrast.js
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'index.css'), 'utf8');
const { themes } = require('../../shared/themes.json');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// The variables of one theme block, found by its selector
function vars(selector) {
  const at = css.indexOf(selector);
  if (at < 0) return null;
  const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
}

const PAIRS = [
  ['text', 'bg', 7, 15],
  ['text', 'surface', 7, 15],
  ['text-muted', 'surface', 4.5],
  ['text-muted', 'bg', 4.5],
  ['sidebar-text', 'sidebar', 7],
  ['primary-text', 'primary', 4.5],
  ['accent-text', 'accent', 4.5],
  ['text', 'accent-soft', 7],
  ['primary', 'surface', 4.5], // links
  ['danger', 'surface', 4.5],
];

for (const { id } of themes) {
  for (const mode of ['light', 'dark']) {
    const v = vars(mode === 'light' ? `[data-theme="${id}"] {` : `[data-mode="dark"][data-theme="${id}"]`);
    if (!v) {
      check(false, `${id} ${mode}: theme block found`);
      continue;
    }
    const problems = PAIRS.filter(([f, b, min, max]) => {
      const r = ratio(v[f], v[b]);
      return !(r >= min) || (max && r > max);
    }).map(([f, b]) => `${f} on ${b} ${ratio(v[f], v[b]).toFixed(1)}`);
    check(problems.length === 0, `${id} ${mode}: comfortable contrast${problems.length ? ` (${problems.join(', ')})` : ''}`);
  }
}

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
