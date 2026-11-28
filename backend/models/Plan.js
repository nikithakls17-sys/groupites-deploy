const mongoose = require('mongoose');

// "Going" / "Remind me": something I plan to go to (Me > My plans). Either a post I'm part of
// (I posted it or pressed Interested) or a campus event. utils/reminders.js sends the reminders.
// Turning reminders off never removes the plan.
const planSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: ['post', 'event'], required: true },
    post: { type: mongoose.Schema.Types.ObjectId, ref: 'Post', default: null },
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'CampusEvent', default: null },
    // This plan's reminders: null = my default (Settings > Notifications), or its own timing
    timing: { type: String, enum: [null, 'morning', 'hour', 'both', 'custom', 'off'], default: null },
    customMinutes: { type: Number, min: 5, max: 7 * 24 * 60, default: null }, // "2 hours before" = 120
    // What it looked like when I said I'm going (to spot a changed time or a cancellation)
    title: { type: String, default: '' },
    start: { type: Date, default: null },
    allDay: { type: Boolean, default: false },
    timezone: { type: String, default: '' }, // the event's (campus events), '' = the viewer's
    // Which reminders went out for this start time (reset when the time changes)
    sent: {
      morning: { type: Boolean, default: false },
      before: { type: Boolean, default: false },
    },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active' },
  },
  { timestamps: true }
);

planSchema.index({ user: 1, post: 1 }, { unique: true, partialFilterExpression: { kind: 'post' } });
planSchema.index({ user: 1, event: 1 }, { unique: true, partialFilterExpression: { kind: 'event' } });
planSchema.index({ status: 1, start: 1 });

module.exports = mongoose.model('Plan', planSchema);
