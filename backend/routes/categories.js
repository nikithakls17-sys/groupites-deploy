const express = require('express');
const CategorySuggestion = require('../models/CategorySuggestion');
const auth = require('../middleware/auth');

const router = express.Router();

// POST /api/categories/suggestions  { text }
router.post('/suggestions', auth, async (req, res) => {
  try {
    const text = String(req.body.text || '').trim();
    if (!text) {
      return res.status(400).json({ message: 'Type a category to suggest' });
    }
    if (text.length > 60) {
      return res.status(400).json({ message: 'Keep suggestions under 60 characters' });
    }
    await CategorySuggestion.create({ user: req.user.id, text });
    res.status(201).json({ message: 'Thanks for the suggestion!' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save suggestion' });
  }
});

module.exports = router;
