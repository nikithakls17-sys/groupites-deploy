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
    // Other spellings people typed that were merged into this tag ("reactjs" -> React), normalised
    aliases: { type: [String], default: [] },
    source: { type: String, enum: ['seed', 'ai', 'keywords'], required: true },
    // The AI check failed or took over 8 s when this was added: it was sorted by keywords (or left
    // Uncategorized) and utils/aiRetry.js asks the AI again later
    aiPending: { type: Boolean, default: false },
    aiAttempts: { type: Number, default: 0 },
  },
  { timestamps: true }
);

tagSchema.index({ aliases: 1 });

tagSchema.statics.normalise = (text) => String(text || '').trim().replace(/\s+/g, ' ').toLowerCase();

// The tag a text means, by its name or any merged spelling; null if nobody has added it yet
tagSchema.statics.lookup = function (text) {
  const name = this.normalise(text);
  return this.findOne({ $or: [{ name }, { aliases: name }] }).lean();
};

module.exports = mongoose.model('Tag', tagSchema);
