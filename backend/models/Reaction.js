const mongoose = require('mongoose');

const REACTIONS = ['thumbs-up', 'celebrate', 'funny', 'idea'];

const reactionSchema = new mongoose.Schema(
  {
    post: { type: mongoose.Schema.Types.ObjectId, ref: 'Post', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, required: true, enum: REACTIONS },
  },
  { timestamps: true }
);

// The database blocks duplicates: one reaction per person on a post
reactionSchema.index({ post: 1, user: 1 }, { unique: true });

module.exports = mongoose.model('Reaction', reactionSchema);
module.exports.REACTIONS = REACTIONS;
