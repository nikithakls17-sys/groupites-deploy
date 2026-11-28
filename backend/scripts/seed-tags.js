// Fills the shared skills & interests list (Tag collection) from the card keywords in
// shared/categories.json, each linked to its card. Safe to run again: existing tags are
// kept and only gain the card link if it's missing.
//   npm run seed:tags
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const { ensureTags } = require('../utils/tagsSetup');

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const { added, total } = await ensureTags();
  console.log(`Tags: ${added} added`);
  console.log(`Shared list now has ${total} tags`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
