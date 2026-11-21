// Task: Move database to MongoDB Atlas. Checks scripts/copy-to-atlas.js:
//   node scripts/test-copy-db.js
// Copies the database in MONGO_URI into a throwaway "<name>_copytest" database on the same server,
// compares them, then deletes the copy. The real database is only read.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const { copyDatabase, hidePassword } = require('./copy-to-atlas');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

// Same server and options, another database name
function copyUriOf(uri) {
  const [, start, name, rest] = /^(mongodb(?:\+srv)?:\/\/[^/?]+)\/?([^?]*)(.*)$/.exec(uri);
  return `${start}/${name || 'test'}_copytest${rest}`;
}

async function countsOf(conn) {
  const names = (await conn.db.listCollections({ type: 'collection' }).toArray()).map((c) => c.name).sort();
  const counts = {};
  for (const n of names) counts[n] = await conn.db.collection(n).countDocuments();
  return counts;
}

(async () => {
  const sourceUri = process.env.MONGO_URI;
  const targetUri = copyUriOf(sourceUri);
  const source = await mongoose.createConnection(sourceUri).asPromise();
  const target = await mongoose.createConnection(targetUri).asPromise();
  try {
    await target.dropDatabase(); // leftovers from a run that crashed
    const before = await countsOf(source);

    const results = await copyDatabase(sourceUri, targetUri);
    const copied = await countsOf(target);
    check(Object.keys(before).length > 0 && results.length === Object.keys(before).length, `copied all ${results.length} collections`);
    check(JSON.stringify(copied) === JSON.stringify(before), 'every collection has the same number of documents');

    const someUser = await source.db.collection('users').findOne();
    const sameUser = someUser && (await target.db.collection('users').findOne({ _id: someUser._id }));
    check(sameUser && sameUser.email === someUser.email && sameUser.password === someUser.password, 'users keep their _id, email and password hash (logins still work)');

    const emailIndex = (await target.db.collection('users').indexes()).find((ix) => ix.key.email === 1);
    check(Boolean(emailIndex?.unique), 'the unique email index was copied');

    let refused = null;
    try {
      await copyDatabase(sourceUri, targetUri);
    } catch (err) {
      refused = err.message;
    }
    check(/already has data/.test(refused || ''), 'refuses to copy into a database that already has data');
    check(JSON.stringify(await countsOf(target)) === JSON.stringify(before), '...and leaves it unchanged');

    await copyDatabase(sourceUri, targetUri, { replace: true });
    check(JSON.stringify(await countsOf(target)) === JSON.stringify(before), '--replace overwrites without doubling anything');

    let same = null;
    try {
      await copyDatabase(sourceUri, sourceUri, { replace: true });
    } catch (err) {
      same = err.message;
    }
    check(/same database/.test(same || ''), 'refuses to copy a database onto itself');
    check(JSON.stringify(await countsOf(source)) === JSON.stringify(before), 'the source database was not changed');

    check(
      hidePassword('mongodb+srv://USER:PASS@cluster0.abcde.mongodb.net/groupites') === 'mongodb+srv://cluster0.abcde.mongodb.net/groupites',
      'printed addresses hide the username and password'
    );
  } finally {
    await target.dropDatabase().catch(() => {});
    await source.close();
    await target.close();
  }

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
