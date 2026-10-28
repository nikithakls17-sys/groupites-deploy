const mongoose = require('mongoose');

// One entry per distinct interest tag anyone has added ("ceramics", "bouldering"...),
// remembering which cards it belongs to. The AI sorts a tag once; everyone after
// that reuses this answer. Tags with no categories are ideas for new cards.
const tagSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true }, // normalised: lowercase, single spaces
    label: { type: String, required: true }, // how it is shown, as first typed
    categories: { type: [String], default: [] },
    source: { type: String, enum: ['ai', 'keywords'], required: true },
  },
  { timestamps: true }
);

tagSchema.statics.normalise = (text) => String(text || '').trim().replace(/\s+/g, ' ').toLowerCase();

module.exports = mongoose.model('Tag', tagSchema);
