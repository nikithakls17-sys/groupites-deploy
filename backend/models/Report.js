const mongoose = require('mongoose');

// Reasons shown in the Report form (the frontend uses the same list)
const REASONS = ['spam', 'harassment', 'inappropriate', 'fake', 'other'];

// Someone reported another user, for the team to review
const reportSchema = new mongoose.Schema(
  {
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reported: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, enum: REASONS, required: true },
    details: { type: String, default: '', maxlength: 1000 },
    status: { type: String, enum: ['open', 'reviewed'], default: 'open' },
  },
  { timestamps: true }
);

reportSchema.index({ reported: 1, createdAt: -1 });

module.exports = mongoose.model('Report', reportSchema);
module.exports.REASONS = REASONS;
