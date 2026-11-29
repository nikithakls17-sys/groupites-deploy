const mongoose = require('mongoose');

// An upcoming event imported from a university's public calendar (utils/campusEvents.js).
// Only students verified at that university see it. Past events are deleted by the daily import.
const campusEventSchema = new mongoose.Schema(
  {
    domain: { type: String, required: true }, // the university, e.g. "ucmo.edu"
    feedUrl: { type: String, required: true },
    uid: { type: String, required: true }, // the calendar's own id: re-imports update, never duplicate
    title: { type: String, required: true, maxlength: 300 },
    description: { type: String, default: '', maxlength: 2000 },
    start: { type: Date, required: true },
    end: { type: Date, default: null },
    allDay: { type: Boolean, default: false },
    location: { type: String, default: '', maxlength: 200 },
    link: { type: String, default: '', maxlength: 600 }, // the official event page
    cards: { type: [String], default: [] }, // our cards (shared/categories.json)
    tags: { type: [String], default: [] }, // our skill tags (Tag labels)
    tagSource: { type: String, enum: ['ai', 'keywords', ''], default: '' },
    fingerprint: { type: String, default: '' }, // changes when anything about the event changes
    tagKey: { type: String, default: '' }, // title + description: re-tagged only when these change
  },
  { timestamps: true }
);

campusEventSchema.index({ domain: 1, uid: 1 }, { unique: true });
campusEventSchema.index({ domain: 1, start: 1 });

module.exports = mongoose.model('CampusEvent', campusEventSchema);
