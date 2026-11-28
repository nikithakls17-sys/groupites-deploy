const mongoose = require('mongoose');

// Feedback from the Feedback tab (every page, logged in or not): the survey in shared/survey.json.
// Admins read it on the Admin page (averages, counts, each response, CSV). Older feedback has
// rating/doing instead of scores/choices and still shows.
const feedbackSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // null = logged out
    doing: { type: String, default: '', maxlength: 500 }, // what were you doing?
    message: { type: String, default: '', maxlength: 2000 }, // what went wrong, or what you liked
    rating: { type: Number, min: 1, max: 5, default: null }, // older feedback form (1-5)
    // The survey: sliders 1-10 by id ({ ease, look, again, uni }) and multi-choice answers by question
    scores: { type: Map, of: Number, default: undefined },
    choices: { type: Map, of: [String], default: undefined },
    screenshot: { type: String, default: '' }, // Cloudinary address, or the picture itself without Cloudinary
    page: { type: String, default: '', maxlength: 300 }, // e.g. /find/university
    device: {
      userAgent: { type: String, default: '', maxlength: 400 },
      screen: { type: String, default: '', maxlength: 30 }, // "390x844"
      viewport: { type: String, default: '', maxlength: 30 },
      language: { type: String, default: '', maxlength: 20 },
      mode: { type: String, default: '', maxlength: 10 }, // light / dark
      touch: { type: Boolean, default: false },
    },
    status: { type: String, enum: ['new', 'done'], default: 'new' },
    doneBy: { type: String, default: '' },
    doneAt: { type: Date, default: null },
  },
  { timestamps: true }
);

feedbackSchema.index({ status: 1, createdAt: -1 });
feedbackSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Feedback', feedbackSchema);
