// The shared skills & interests list (Tag collection), filled from the card keywords in
// shared/categories.json. Only adds what's missing, so it's safe to run any time: on a brand-new
// database (a fresh Atlas cluster) the Skills & Interests page then works straight away.
const Tag = require('../models/Tag');
const { groups } = require('../../shared/categories.json');

// Short keywords that read better in capitals
const ACRONYMS = new Set(['ai', 'xr', 'vr', 'ar', 'dj', 'pc', 'tv']);
const toLabel = (keyword) => (ACRONYMS.has(keyword) ? keyword.toUpperCase() : keyword.charAt(0).toUpperCase() + keyword.slice(1));

// -> { added, total }
async function ensureTags() {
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
  return { added: result.upsertedCount, total: await Tag.countDocuments() };
}

module.exports = { ensureTags, toLabel };
