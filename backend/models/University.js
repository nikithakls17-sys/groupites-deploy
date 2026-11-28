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
    calendarFeeds: { type: [feedSchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model('University', universitySchema);
