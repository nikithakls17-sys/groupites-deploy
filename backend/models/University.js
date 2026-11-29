const mongoose = require('mongoose');

// A university whose public event calendars we import (utils/campusEvents.js). Matched to students
// by the email domain they verified with (User.universityDomain), e.g. "ucmo.edu".
const feedSchema = new mongoose.Schema(
  {
    url: { type: String, required: true, maxlength: 500 },
    type: { type: String, enum: ['ical', 'rss'], default: 'ical' },
    addedBy: { type: String, default: '' }, // admin email
    lastImportedAt: { type: Date, default: null },
    lastCount: { type: Number, default: 0 }, // upcoming events in the last import
    lastError: { type: String, default: '' },
  },
  { timestamps: true }
);

const universitySchema = new mongoose.Schema(
  {
    domain: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    short: { type: String, default: '', maxlength: 20 }, // "UCM", for "Happening at UCM"
    // Where campus events stand on the map (the events only name a building)
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    // IANA time zone, e.g. "America/Chicago": event times are shown in it, with a label ("6:00 PM CST")
    timezone: { type: String, default: '' },
    calendarFeeds: { type: [feedSchema], default: [] },
    // Looking for its calendar by itself (when a student verifies here): searching | found |
    // pending (found, waiting for an admin) | failed. step = the page being checked
    discovery: {
      status: { type: String, enum: ['', 'searching', 'found', 'pending', 'failed'], default: '' },
      at: { type: Date, default: null },
      step: { type: String, default: '' },
      feedUrl: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('University', universitySchema);
