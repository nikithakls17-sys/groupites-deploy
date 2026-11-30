// Runs every scripts/test-*.js one after another and shows PASS or FAIL for each.
//   npm test               all of them
//   npm test -- matches    only the scripts whose name contains "matches"
// The backend must be running (npm start), with the seeded users (npm run seed).
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const API = process.env.API || 'http://localhost:5000';
const BACKEND_DIR = path.join(__dirname, '..');
const TIMEOUT_MS = 120000; // one script gets two minutes

// Some tests leave messages behind (the paging test sends 120), and notifications about test posts
// they deleted. Remove them so every run starts the same.
async function cleanUp() {
  if (!process.env.MONGO_URI) return;
  try {
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 3000 });
    await mongoose.connection.db.collection('messages').deleteMany({
      $or: [{ text: { $regex: '^dm msg ' } }, { text: 'panel test msg' }],
    });
    // Tests create posts that notify real accounts ("fits your skills") and then delete them:
    // remove notifications about posts that no longer exist, so nobody is left with test junk
    const db = mongoose.connection.db;
    const postIds = (await db.collection('posts').find({}, { projection: { _id: 1 } }).toArray()).map((p) => p._id);
    await db.collection('notifications').deleteMany({ post: { $ne: null, $nin: postIds } });
  } catch (err) {
    console.log(`(could not clean up test messages: ${err.message})`);
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

// Only verified students can create posts, and only user13 is verified in the seed data. The older
// test scripts create posts as user1..user4, so they count as verified while the tests run and
// go back to not verified afterwards (test-verification.js checks the real rule).
const TEST_POSTERS = [1, 2, 3, 4].map((n) => `user${n}@seed.test`);
async function setTestPosters(verified) {
  if (!process.env.MONGO_URI) return;
  try {
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 3000 });
    await mongoose.connection.db.collection('users').updateMany({ email: { $in: TEST_POSTERS } }, { $set: { verified } });
  } catch (err) {
    console.log(`(could not ${verified ? 'prepare' : 'reset'} the test posters: ${err.message})`);
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

(async () => {
  try {
    await fetch(`${API}/api/notifications`); // any answer (even 401) means the backend is up
  } catch {
    console.error(`Cannot reach the backend at ${API}.`);
    console.error('Start it first with "npm start" (and run "npm run seed" once for the test accounts).');
    process.exit(1);
  }

  const filter = process.argv[2];
  const files = fs
    .readdirSync(__dirname)
    .filter((f) => /^test-.*\.js$/.test(f) && (!filter || f.includes(filter)))
    .sort();
  if (files.length === 0) {
    console.error(filter ? `No test script has "${filter}" in its name.` : 'No test scripts found.');
    process.exit(1);
  }

  console.log(`Running ${files.length} test script(s) against ${API}\n`);
  await cleanUp();
  await setTestPosters(true);

  const failures = [];
  let totalChecks = 0;
  for (const file of files) {
    const started = Date.now();
    const run = spawnSync(process.execPath, [path.join(__dirname, file)], {
      cwd: BACKEND_DIR,
      encoding: 'utf8',
      timeout: TIMEOUT_MS,
    });
    const output = `${run.stdout || ''}${run.stderr || ''}`;
    const checks = (output.match(/^PASS\b/gm) || []).length;
    totalChecks += checks;
    // Failed = crashed or exited with an error, OR printed a FAIL line (older scripts may not set an exit code)
    const sawFail = /^FAIL\b|check\(s\) failed|Some checks FAILED/m.test(output);
    const ok = run.status === 0 && !run.error && !sawFail;
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${file.padEnd(30)} ${checks ? `${checks} checks` : '-'}, ${seconds}s`);
    if (!ok) failures.push({ file, output, error: run.error?.message });
  }

  await cleanUp();
  await setTestPosters(false);

  console.log(`\n${files.length - failures.length} passed, ${failures.length} failed (${totalChecks} checks in total)`);
  for (const f of failures) {
    console.log(`\n----- ${f.file} -----`);
    if (f.error) console.log(`Could not finish: ${f.error}`);
    console.log(f.output.trim());
  }
  process.exit(failures.length ? 1 : 0);
})();

