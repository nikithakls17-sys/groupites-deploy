const mongoose = require('mongoose');

// How far one person has read in one post's group chat: the newest message they've seen.
// One row per person per chat; it only ever moves forward (see utils/chatReads.js). Used for "Seen by".
const chatReadSchema = new mongoose.Schema(
  {
    post: { type: mongoose.Schema.Types.ObjectId, ref: 'Post', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    lastRead: { type: mongoose.Schema.Types.ObjectId, ref: 'GroupMessage', required: true },
  },
  { timestamps: true }
);

chatReadSchema.index({ post: 1, user: 1 }, { unique: true });

module.exports = mongoose.model('ChatRead', chatReadSchema);
