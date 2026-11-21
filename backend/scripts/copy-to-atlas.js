// Copies every collection (documents and indexes) from one MongoDB database to another.
// Made for moving the local database to the shared MongoDB Atlas one:
//
//   node scripts/copy-to-atlas.js "mongodb+srv://USER:PASS@cluster0.abcde.mongodb.net/groupites"
//
// Reads from SOURCE_URI (default: the local database, mongodb://127.0.0.1:27017/groupites).
// Stops without changing anything if the target already has data; add --replace to empty those
// collections first. Nothing is ever deleted from the source.
const mongoose = require('mongoose');

const DEFAULT_SOURCE = 'mongodb://127.0.0.1:27017/groupites';
const BATCH = 500;

// "mongodb+srv://user:secret@host/db" -> "mongodb+srv://host/db", safe to print
const hidePassword = (uri) => String(uri).replace(/\/\/[^@/]*@/, '//');

async function open(uri) {
  return mongoose.createConnection(uri, { serverSelectionTimeoutMS: 10000 }).asPromise();
}

// -> [{ name, copied, indexes }]
async function copyDatabase(sourceUri, targetUri, { replace = false, log = () => {} } = {}) {
  const source = await open(sourceUri);
  const target = await open(targetUri);
  try {
    if (source.host === target.host && source.port === target.port && source.name === target.name) {
      throw new Error('Source and target are the same database.');
    }

    const collections = (await source.db.listCollections({ type: 'collection' }).toArray())
      .map((c) => c.name)
      .filter((name) => !name.startsWith('system.'))
      .sort();

    // Check everything first, so a refusal leaves the target untouched
    if (!replace) {
      const notEmpty = [];
      for (const name of collections) {
        if (await target.db.collection(name).estimatedDocumentCount()) notEmpty.push(name);
      }
      if (notEmpty.length) {
        throw new Error(
          `The target already has data in: ${notEmpty.join(', ')}. ` +
            'Run again with --replace to overwrite those collections.'
        );
      }
    }

    const results = [];
    for (const name of collections) {
      const from = source.db.collection(name);
      const to = target.db.collection(name);
      if (replace) await to.deleteMany({});

      let copied = 0;
      let batch = [];
      for await (const doc of from.find()) {
        batch.push(doc);
        if (batch.length === BATCH) {
          await to.insertMany(batch, { ordered: false });
          copied += batch.length;
          batch = [];
        }
      }
      if (batch.length) {
        await to.insertMany(batch, { ordered: false });
        copied += batch.length;
      }

      // Indexes too (unique email, lat/lng, ...); _id_ always exists already
      const indexes = (await from.indexes()).filter((ix) => ix.name !== '_id_');
      if (indexes.length) {
        await to.createIndexes(indexes.map(({ v, ns, ...spec }) => spec));
      }

      const count = await to.countDocuments();
      if (count !== copied) throw new Error(`${name}: copied ${copied} but the target has ${count}.`);
      results.push({ name, copied, indexes: indexes.length });
      log(`  ${name.padEnd(22)} ${String(copied).padStart(6)} documents, ${indexes.length} index(es)`);
    }
    return results;
  } finally {
    await source.close();
    await target.close();
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const replace = args.includes('--replace');
  const targetUri = args.find((a) => !a.startsWith('--')) || process.env.TARGET_URI;
  const sourceUri = process.env.SOURCE_URI || DEFAULT_SOURCE;

  if (!targetUri) {
    console.error('Give the Atlas address to copy to, in quotes:');
    console.error('  node scripts/copy-to-atlas.js "mongodb+srv://USER:PASS@cluster0.abcde.mongodb.net/groupites"');
    process.exit(1);
  }
  // Without a name after the last "/", Atlas would put everything in a database called "test"
  const dbName = new URL(targetUri.replace(/^mongodb(\+srv)?:/, 'http:')).pathname.slice(1);
  if (!dbName) {
    console.error('Add the database name to the address: ...mongodb.net/groupites?retryWrites=true');
    process.exit(1);
  }

  console.log(`Copying ${hidePassword(sourceUri)}\n     to ${hidePassword(targetUri)}\n`);
  copyDatabase(sourceUri, targetUri, { replace, log: console.log })
    .then((results) => {
      const total = results.reduce((sum, r) => sum + r.copied, 0);
      console.log(`\nDone: ${total} documents in ${results.length} collections.`);
      console.log('Now set MONGO_URI in backend/.env to the Atlas address and restart the backend.');
      process.exit(0);
    })
    .catch((err) => {
      console.error(`\nCopy failed: ${err.message}`);
      if (/bad auth|authentication failed/i.test(err.message)) {
        console.error('Check the username and password (Atlas > Database Access).');
      } else if (/ENOTFOUND|querySrv|timed out|Server selection/i.test(err.message)) {
        console.error("Check the cluster address, and that Atlas > Network Access allows your IP (or 0.0.0.0/0).");
      }
      process.exit(1);
    });
}

module.exports = { copyDatabase, hidePassword };
