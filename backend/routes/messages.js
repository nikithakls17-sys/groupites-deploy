const express = require('express');
const mongoose = require('mongoose');
const Message = require('../models/Message');
const User = require('../models/User');
const auth = require('../middleware/auth');

const router = express.Router();

// POST /api/messages  { recipientId, text }  -> saved message
// (Nikitha's frontend sends recipientId; plain "recipient" is accepted too)
router.post('/', auth, async (req, res) => {
  try {
    const recipientId = req.body.recipientId || req.body.recipient;
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';

    if (!mongoose.isValidObjectId(recipientId)) {
      return res.status(400).json({ message: 'Invalid recipient' });
    }
    if (String(recipientId) === String(req.user.id)) {
      return res.status(400).json({ message: 'You cannot message yourself' });
    }
    if (!text) {
      return res.status(400).json({ message: 'Message text is required' });
    }
    if (text.length > 2000) {
      return res.status(400).json({ message: 'Message must be at most 2000 characters' });
    }
    if (!(await User.exists({ _id: recipientId }))) {
      return res.status(404).json({ message: 'Recipient not found' });
    }

    const msg = await Message.create({ sender: req.user.id, recipient: recipientId, text });
    res.status(201).json(msg);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not send message' });
  }
});

module.exports = router;
