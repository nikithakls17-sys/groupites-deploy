const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    sender:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    text:      { type: String, required: true, trim: true, maxlength: 2000 },
    readAt:    { type: Date, default: null }, // null = the recipient hasn't read it yet
  },
  { timestamps: true } // adds createdAt (the message timestamp) and updatedAt
);

// Alias so the "timestamp" in the task description exists too
messageSchema.virtual('timestamp').get(function () {
  return this.createdAt;
});
messageSchema.set('toJSON', { virtuals: true });

// Fast conversation lookups, oldest to newest
messageSchema.index({ sender: 1, recipient: 1, createdAt: 1 });

module.exports = mongoose.model('Message', messageSchema);