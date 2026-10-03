const mongoose = require('mongoose');

// Feed categories shown as cards on the frontend (keep in sync with
// FEED_CATEGORIES in frontend/src/data/taxonomy.js)
const CATEGORIES = [
  'Tech',
  'Arts & Crafts',
  'Music',
  'Sports & Fitness',
  'Business & Leadership',
  'Writing & Communication',
  'Food & Cooking',
  'Entertainment',
  'Performing Arts',
  'Outdoors',
  'Reading & Learning',
  'Travel & Culture',
];

const postSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    category: { type: String, required: true, enum: CATEGORIES },
    text: { type: String, default: '', maxlength: 2000 },
    // Pictures stored as data URLs (resized in the browser before upload)
    images: { type: [String], default: [] },
  },
  { timestamps: true }
);

postSchema.index({ category: 1, createdAt: -1 });

module.exports = mongoose.model('Post', postSchema);
module.exports.CATEGORIES = CATEGORIES;
