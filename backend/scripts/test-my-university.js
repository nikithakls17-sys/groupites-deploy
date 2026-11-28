// Me > University: verifying your university email and linking your campus events in one place,
// third in Me (after Profile and Skills), and step 3 of setup (optional, can be skipped).
//   node scripts/test-my-university.js
const fs = require('node:fs');
const path = require('node:path');

const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

const page = read('pages/MyUniversity.jsx');
const me = read('pages/Me.jsx');
const app = read('App.jsx');
const links = [...me.matchAll(/page: '(\w+)'/g)].map((m) => m[1]);
check(links.slice(0, 3).join(',') === 'profile,interests,myuniversity', `Me: Profile, Skills, then University (${links.slice(0, 4).join(', ')})`);
check(/myuniversity: '\/me\/university'/.test(app) && /case 'myuniversity'/.test(app), 'it has its own page at /me/university');
check(/<VerifyEmail/.test(page) && /Verify your university email/.test(page), 'step 1: verify your university email, right there');
check(/<ConnectCalendar/.test(page) && /How to link/.test(page) && /Subscribe/.test(page) && /Add to calendar/.test(page) && /Check link/.test(page), 'step 2: how to link your campus events, step by step, with the Connect box');
check(/calendar is connected/.test(page) && /See the events/.test(page), 'when it’s connected it says so, with a way to the events');
check(/Verify your university email first/.test(page), 'without a verified email, step 2 says to verify first');
check(/fromSetup && !verified/.test(app) && /setPage\('myuniversity'\)/.test(app) && /onDone\?\.\(setupMode\)/.test(read('pages/Interests.jsx')), 'after setup, unverified students land on it as step 3');
check(/Skip for now/.test(page) && /Your university \(optional\)/.test(read('components/SetupSteps.jsx')) && /Step \{stepNumber\} of 3/.test(read('components/SetupSteps.jsx')), 'it’s an optional step 3 of 3 that can be skipped');
check(/onVerify=\{\(\) => setPage\('myuniversity'\)\}/.test(app), 'Find › University’s “Verify” button goes there too');

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
