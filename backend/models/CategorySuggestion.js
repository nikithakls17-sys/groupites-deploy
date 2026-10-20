const mongoose = require('mongoose');

// Categories users would like added, from the box on the Interests page
const categorySuggestionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true, maxlength: 60 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CategorySuggestion', categorySuggestionSchema);
