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
  // Profile picture as a small JPEG data URL (resized in the browser)
  avatar: { type: String, default: '' },
  city: { type: String, default: '' },
  state: { type: String, default: '' },
  country: { type: String, default: '' },
  // School they go to, e.g. "University of Central Missouri"; '' = not given.
  // Used by Find to show what's happening at your university.
  university: { type: String, default: '', maxlength: 120 },
  // Coordinates of the user's city, used for "within N miles" filters
  lat: { type: Number, default: null },
  lng: { type: Number, default: null },
});

// The nearby map looks people up in a box of latitude and longitude around a city
userSchema.index({ lat: 1, lng: 1 });

module.exports = mongoose.model('User', userSchema);