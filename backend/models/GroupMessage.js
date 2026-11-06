const mongoose = require('mongoose');

// One message in a post's group chat
const groupMessageSchema = new mongoose.Schema(
  {
    post: { type: mongoose.Schema.Types.ObjectId, ref: 'Post', required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { timestamps: true }
);

// Loading a chat's history, oldest to newest
groupMessageSchema.index({ post: 1, createdAt: 1 });

module.exports = mongoose.model('GroupMessage', groupMessageSchema);

