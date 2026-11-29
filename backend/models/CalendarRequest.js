const mongoose = require('mongoose');

// A student asking to connect their university's calendar (Find > University > Connect it).
// Approved automatically when the feed is on the university's own website, otherwise an admin
// approves or rejects it on Admin > University calendars.
const calendarRequestSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    studentName: { type: String, default: '' },
    domain: { type: String, required: true, lowercase: true }, // the student's verified university, e.g. ku.edu
    universityName: { type: String, default: '' },
    pageUrl: { type: String, default: '', maxlength: 600 }, // what they pasted (or where we found it)
    feedUrl: { type: String, default: '', maxlength: 600 }, // the feed found there ('' = "Ask us to connect my school")
    // pasted by a student, found automatically, or "Ask us to connect my school"
    source: { type: String, enum: ['pasted', 'discovered', 'ask'], default: 'pasted' },
    feedType: { type: String, enum: ['ical', 'rss'], default: 'ical' },
    timezone: { type: String, default: '' }, // from the feed, if it says
    preview: {
      count: { type: Number, default: 0 },
      titles: { type: [String], default: [] },
    },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    decidedBy: { type: String, default: '' }, // 'auto' or the admin's email
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

calendarRequestSchema.index({ user: 1, status: 1 });
calendarRequestSchema.index({ domain: 1, createdAt: -1 });
calendarRequestSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('CalendarRequest', calendarRequestSchema);
