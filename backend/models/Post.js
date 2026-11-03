const mongoose = require('mongoose');

// Feed categories, grouped for the Interests page. The list lives in
// shared/categories.json so the frontend reads the very same names.
const { groups } = require('../../shared/categories.json');
const CATEGORIES = groups.flatMap((g) => g.categories.map((c) => c.name));

const postSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    category: { type: String, required: true, enum: CATEGORIES },
    text: { type: String, default: '', maxlength: 2000 },
    // Pictures stored as data URLs (resized in the browser before upload)
    images: { type: [String], default: [] },
    // The author marked this post done (members found or event over)
    closed: { type: Boolean, default: false },
  },
  { timestamps: true }
);

postSchema.index({ category: 1, createdAt: -1 });

module.exports = mongoose.model('Post', postSchema);
module.exports.CATEGORIES = CATEGORIES;
