const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, default: '' },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  bio: { type: String, default: '' },
  skills: { type: [String], default: [] },
  interests: { type: [String], default: [] },
  city: { type: String, default: '' },
  state: { type: String, default: '' },
  country: { type: String, default: '' },
});

module.exports = mongoose.model('User', userSchema);