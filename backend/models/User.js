const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, default: '' },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  bio: { type: String, default: '' },
  skills: { type: [String], default: [] },
  interests: { type: [String], default: [] },
  // Post categories picked on the Interests page (names from shared/categories.json)
  categories: { type: [String], default: [] },
  theme: { type: String, default: '' }, // id from shared/themes.json; '' = not picked yet
  // Light or dark version of that theme; 'system' follows the device. '' = not picked yet.
  themeMode: { type: String, enum: ['', 'light', 'dark', 'system'], default: '' },
  // Profile picture as a small JPEG data URL (resized in the browser)
  avatar: { type: String, default: '' },
  // Stick figure character (utils/figure.js, shared/figure.json). New users get a random one.
  figure: {
    type: new mongoose.Schema(
      { color: String, body: String, hair: String, eyes: String, arms: String, hat: String, accessory: String, accColor: String, aid: String },
      { _id: false }
    ),
    default: () => require('../utils/figure').randomFigure(),
  },
  city: { type: String, default: '' },
  state: { type: String, default: '' },
  country: { type: String, default: '' },
  // School they go to, e.g. "University of Central Missouri"; '' = not given.
  // Used by Find to show what's happening at your university.
  university: { type: String, default: '', maxlength: 120 },
  // Verified student: confirmed a 6-digit code sent to their university email. Then `university`
  // comes from the email's domain (data/universities.json) and can't be edited. Only verified
  // students can create posts (utils/verification.js).
  verified: { type: Boolean, default: false },
  // Example account from scripts/seed-demo.js (@demo.groupites): shown with an "Example" tag,
  // can't be messaged, joined or connected with, and can't log in (random password)
  demo: { type: Boolean, default: false },
  // Admins review posts held as "pending" (utils/admin.js). Set with scripts/make-admin.js
  // or list the emails in ADMIN_EMAILS.
  role: { type: String, enum: ['member', 'admin'], default: 'member' },
  verifiedAt: { type: Date, default: null },
  universityDomain: { type: String, default: '' }, // e.g. "ucmo.edu"
  // The login email before they verified a different university email (restored if they remove it)
  emailBeforeVerify: { type: String, default: undefined },
  // The current code, as a keyed hash (never the code itself). Not loaded unless asked for.
  verifyCode: {
    type: { hash: String, expiresAt: Date, attempts: { type: Number, default: 0 }, sentAt: Date, email: String },
    select: false,
    default: undefined,
  },
  // Settings > Notifications: each kind can be turned off (respected by the server)
  notificationSettings: {
    message: { type: Boolean, default: true },
    connection_request: { type: Boolean, default: true },
    connection_accepted: { type: Boolean, default: true },
    post_fits_skills: { type: Boolean, default: true },
    connection_post: { type: Boolean, default: true },
    interested: { type: Boolean, default: true },
    campus_event: { type: Boolean, default: true },
  },
  // People they pressed "Not now" on in People you may want to know
  hiddenSuggestions: { type: [mongoose.Schema.Types.ObjectId], default: [] },
  // Reminders for My plans: when (morning of / 1 hour before / both / off) and whether to email them
  reminderSettings: {
    timing: { type: String, enum: ['morning', 'hour', 'both', 'off'], default: 'both' },
    email: { type: Boolean, default: false }, // off by default, to save the free email limit
  },
  // When they finished or skipped the first-time tour (null = show it after setup)
  tourDoneAt: { type: Date, default: null },
  // The browser's time zone (e.g. "America/Chicago"), for "8 AM the morning of"
  timezone: { type: String, default: '' },
  // Coordinates of the user's city, used for "within N miles" filters
  lat: { type: Number, default: null },
  lng: { type: Number, default: null },
});

// The nearby map looks people up in a box of latitude and longitude around a city
userSchema.index({ lat: 1, lng: 1 });

module.exports = mongoose.model('User', userSchema);