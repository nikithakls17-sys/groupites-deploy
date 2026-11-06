const mongoose = require('mongoose');

// Someone pressed "Interested" on a post. One row per person per post.
const interestSchema = new mongoose.Schema(
  {
    post: { type: mongoose.Schema.Types.ObjectId, ref: 'Post', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

// The same person can't be interested in the same post twice
interestSchema.index({ post: 1, user: 1 }, { unique: true });

module.exports = mongoose.model('Interest', interestSchema);
