const mongoose = require('mongoose');

// When each person last looked at their matches / at who is interested in their posts (one row per user).
// Kept separate from User so the profile code stays untouched.
const seenSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    matchesSeenAt: { type: Date, default: Date.now },
    // Older rows don't have this one: they fall back to matchesSeenAt (see routes/notifications.js)
    interestedSeenAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Seen', seenSchema);