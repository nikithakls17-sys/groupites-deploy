// Fills the shared skills & interests list (Tag collection) from the card keywords in
// shared/categories.json, each linked to its card. Safe to run again: existing tags are
// kept and only gain the card link if it's missing.
//   npm run seed:tags
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const Tag = require('../models/Tag');
const { groups } = require('../../shared/categories.json');

// Short keywords that read better in capitals
const ACRONYMS = new Set(['ai', 'xr', 'vr', 'ar', 'dj', 'pc', 'tv']);
const toLabel = (keyword) =>
  ACRONYMS.has(keyword) ? keyword.toUpperCase() : keyword.charAt(0).toUpperCase() + keyword.slice(1);

async function main() {
  await mongoose.connect(process.env.MONGO_URI);

  const ops = groups.flatMap((g) =>
    g.categories.flatMap((card) =>
      card.keywords.map((keyword) => ({
        updateOne: {
          filter: { name: Tag.normalise(keyword) },
          update: {
            $setOnInsert: { name: Tag.normalise(keyword), label: toLabel(keyword), source: 'seed' },
            $addToSet: { categories: card.name },
          },
          upsert: true,
        },
      }))
    )
  );

  const result = await Tag.bulkWrite(ops);
  console.log(`Tags: ${result.upsertedCount} added, ${ops.length - result.upsertedCount} already there`);
  console.log(`Shared list now has ${await Tag.countDocuments()} tags`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
