const mongoose = require('mongoose');

// Feed categories, grouped for the Interests page. The list lives in
// shared/categories.json so the frontend reads the very same names.
const { groups } = require('../../shared/categories.json');
const CATEGORIES = groups.flatMap((g) => g.categories.map((c) => c.name));
const MODES = ['in-person', 'online'];
const STATUSES = ['live', 'pending', 'rejected'];
// Add to any query for posts other people can see (older posts without a status are live)
const VISIBLE = Object.freeze({ status: { $nin: ['pending', 'rejected'] } });

const postSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    category: { type: String, required: true, enum: CATEGORIES },
    text: { type: String, default: '', maxlength: 2000 },
    // Picture addresses on Cloudinary (resized in the browser before upload). Older posts, and
    // backends without Cloudinary keys, hold the pictures themselves as data URLs.
    images: { type: [String], default: [] },
    // The author marked this post done (members found or event over)
    closed: { type: Boolean, default: false },
    mode: { type: String, enum: MODES, default: 'in-person' },
    peopleNeededMin: { type: Number, min: 1, max: 1000, default: null },
    peopleNeededMax: { type: Number, min: 1, max: 1000, default: null },
    // Optional "When": the event or meet-up time (utils/eventDate.js). null = no set time.
    eventDate: { type: Date, default: null },
    // "Go together": the campus event this post plans to go to (University tab). A copy of the
    // event's title, time and place, so the post still reads right if the calendar drops it.
    campusEvent: {
      type: new mongoose.Schema(
        { id: { type: mongoose.Schema.Types.ObjectId, ref: 'CampusEvent' }, title: String, start: Date, allDay: Boolean, location: String, domain: String, timezone: String },
        { _id: false }
      ),
      default: undefined,
    },
    // Where it stands on the map (utils/mapPlaces.js): already moved away from where the poster
    // really is. Older posts have none and get a stable spot near the author's city centre.
    location: {
      type: new mongoose.Schema({ lat: Number, lng: Number }, { _id: false }),
      default: undefined,
    },
    // A few words for the map speech bubble, written by the AI when posted ('' = use the text)
    bubbleTopic: { type: String, default: '' },
    // Content moderation (utils/moderation.js). live = everyone sees it; pending = only the author
    // and admins see it until a retry passes or an admin approves; rejected = an admin said no.
    // Older posts have no status and count as live.
    status: { type: String, enum: STATUSES, default: 'live' },
    moderation: {
      by: { type: String, default: '' }, // which check decided: words, a model name, admin, check-failed
      reason: { type: String, default: '' },
      categories: { type: [String], default: undefined },
      imagesPending: { type: Boolean, default: false }, // pictures still need a human look
      attempts: { type: Number, default: 0 }, // automatic re-checks so far (utils/moderationRetry.js)
      checkedAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

postSchema.index({ category: 1, createdAt: -1 });
postSchema.index({ eventDate: 1 });
postSchema.index({ status: 1, createdAt: -1 });
postSchema.index({ 'location.lat': 1, 'location.lng': 1 }); // the map: posts in the area on screen

postSchema.index({ 'campusEvent.id': 1 }, { sparse: true });

module.exports = mongoose.model('Post', postSchema);
module.exports.CATEGORIES = CATEGORIES;
module.exports.MODES = MODES;
module.exports.STATUSES = STATUSES;
module.exports.VISIBLE = VISIBLE;
