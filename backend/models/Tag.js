const mongoose = require('mongoose');

// The shared master list of skills & interests ("React", "Ceramics"...) that every user
// picks from, each linked to the cards it belongs to. Seeded from the card keywords in
// shared/categories.json (scripts/seed-tags.js); new ones typed by users are checked by
// the AI once and then added here for everyone.
const tagSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true }, // normalised: lowercase, single spaces
    label: { type: String, required: true }, // how it is shown, e.g. "React"
    categories: { type: [String], default: [] },
    source: { type: String, enum: ['seed', 'ai', 'keywords'], required: true },
  },
  { timestamps: true }
);

tagSchema.statics.normalise = (text) => String(text || '').trim().replace(/\s+/g, ' ').toLowerCase();

module.exports = mongoose.model('Tag', tagSchema);
