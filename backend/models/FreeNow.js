const mongoose = require('mongoose');

// "I'm free right now" on the map: what for and until when. The spot is already moved ~200 m
// from where the person said they are (utils/mapPlaces.js). Mongo deletes the row soon after
// `until` (TTL index); the map also hides it the moment `until` passes.
const ACTIVITIES = ['coffee', 'study', 'sports', 'food', 'walk', 'games', 'anything'];

const freeNowSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    activity: { type: String, enum: ACTIVITIES, required: true },
    until: { type: Date, required: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
  },
  { timestamps: true }
);

freeNowSchema.index({ until: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('FreeNow', freeNowSchema);
module.exports.ACTIVITIES = ACTIVITIES;
