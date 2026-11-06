const mongoose = require('mongoose');

const certificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, maxlength: 120 },
    issuer: { type: String, required: true, maxlength: 120 },
    date: { type: String, default: '' }, // "YYYY-MM-DD"; '' = not given
    link: { type: String, default: '', maxlength: 500 },
    // The skill it backs up, one of the owner's skills & interests. A tag with a
    // certification linked to it counts as a skill (rather than just an interest) in Find.
    skill: { type: String, default: '', maxlength: 60 },
  },
  { timestamps: true }
);

certificationSchema.index({ user: 1, date: -1 });
certificationSchema.index({ skill: 1 });

module.exports = mongoose.model('Certification', certificationSchema);
