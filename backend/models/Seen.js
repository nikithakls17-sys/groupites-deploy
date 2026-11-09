const mongoose = require('mongoose');

// When each person last looked at their matches page (one row per user).
// Kept separate from User so the profile code stays untouched.
const seenSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    matchesSeenAt: { type: Date, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Seen', seenSchema);