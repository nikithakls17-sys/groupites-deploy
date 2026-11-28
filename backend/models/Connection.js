const mongoose = require('mongoose');

// A professional connection between two people: requested by one, accepted by the other.
// pending = a request waiting for an answer; accepted = connected. Declining, cancelling or
// removing deletes the row, so they can connect again later.
const connectionSchema = new mongoose.Schema(
  {
    requester: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Both ids sorted and joined, so one pair can only ever have one row (whoever asked first)
    pair: { type: String, required: true, unique: true },
    status: { type: String, enum: ['pending', 'accepted'], default: 'pending' },
    acceptedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

connectionSchema.index({ requester: 1, status: 1 });
connectionSchema.index({ recipient: 1, status: 1 });

connectionSchema.statics.pairKey = (a, b) => [String(a), String(b)].sort().join(':');

module.exports = mongoose.model('Connection', connectionSchema);
