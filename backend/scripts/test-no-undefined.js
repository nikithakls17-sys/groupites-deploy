// The frontend never uses a variable or component that doesn't exist (like the removed
// "likesLoadError" that crashed the Cards feed on the live site). Runs the frontend's linter.
//   node scripts/test-no-undefined.js
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const FRONTEND = path.join(__dirname, '..', '..', 'frontend');
const run = spawnSync('npx', ['oxlint', '-A', 'all', '-D', 'no-undef', '-D', 'react/jsx-no-undef', 'src'], { cwd: FRONTEND, encoding: 'utf8', shell: true });
const out = `${run.stdout}${run.stderr}`;
const problems = out.split('\n').filter((l) => /no-undef|jsx-no-undef/.test(l));
problems.slice(0, 10).forEach((l) => console.log('  ' + l.trim()));
const ok = run.status === 0 && problems.length === 0;
console.log(`${ok ? 'PASS' : 'FAIL'} no undefined variables or components in the frontend${ok ? '' : ` (${problems.length})`}`);
console.log(ok ? '\nAll checks passed' : '\n1 check(s) failed');
process.exitCode = ok ? 0 : 1;
