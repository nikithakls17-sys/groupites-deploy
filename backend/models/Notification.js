const mongoose = require('mongoose');

// Notifications that are events (stored when they happen). Messages and "Interested in your post"
// are worked out from their own collections in routes/notifications.js instead.
const TYPES = ['connection_request', 'connection_accepted', 'post_fits_skills', 'connection_post', 'campus_event', 'calendar_connected', 'reminder', 'plan_changed'];

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // who it's for
    type: { type: String, enum: TYPES, required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // who caused it
    post: { type: mongoose.Schema.Types.ObjectId, ref: 'Post', default: null },
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'CampusEvent', default: null }, // campus_event
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', default: null }, // reminder / plan_changed
    text: { type: String, default: '' }, // e.g. "Matches 2 of your skills: pottery, painting"
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, type: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
module.exports.TYPES = TYPES;
