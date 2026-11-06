const express = require('express');
const Post = require('../models/Post');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { hiddenUserIds } = require('../utils/blocks');

// GET /api/search?q=guitar lessons -> { people: [...], posts: [...] }
// Backs the Find bar. Every word has to match somewhere (in any order):
//   people: name, skills & interests, city or state
//   posts:  the post's text, its card, or its author's name
// Blocked people (either way) and their posts are left out.
const router = express.Router();

const MAX_RESULTS = 20;
const MAX_WORDS = 6;
const SNIPPET_CHARS = 200;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

router.get('/', auth, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const words = q.split(/\s+/).filter(Boolean).slice(0, MAX_WORDS);
    if (q.length < 2) return res.json({ people: [], posts: [] });

    const regexes = words.map((w) => new RegExp(escapeRegex(w), 'i'));
    const hidden = await hiddenUserIds(req.user.id);

    const peopleQuery = User.find({
      _id: { $nin: [req.user.id, ...hidden] },
      $and: regexes.map((rx) => ({
        $or: [{ name: rx }, { interests: rx }, { skills: rx }, { city: rx }, { state: rx }],
      })),
    })
      .select('name avatar city state interests')
      .limit(MAX_RESULTS)
      .lean();

    // Authors whose name matches each word, so "maya photography" finds Maya's photography posts
    const authorsPerWord = await Promise.all(
      regexes.map((rx) => User.find({ name: rx }).select('_id').limit(200).lean())
    );
    const postsQuery = Post.find({
      author: { $nin: hidden },
      $and: regexes.map((rx, i) => ({
        $or: [{ text: rx }, { category: rx }, { author: { $in: authorsPerWord[i].map((u) => u._id) } }],
      })),
    })
      .sort({ createdAt: -1 })
      .limit(MAX_RESULTS)
      .select('category text mode closed createdAt author') // not images: they're big
      .populate('author', 'name avatar')
      .lean();

    const [people, posts] = await Promise.all([peopleQuery, postsQuery]);

    res.json({
      people: people.map((u) => ({
        id: u._id,
        name: u.name,
        avatar: u.avatar,
        place: [u.city, u.state].filter(Boolean).join(', '),
        interests: u.interests || [],
      })),
      posts: posts
        .filter((p) => p.author) // skip posts whose author was deleted
        .map((p) => ({
          id: p._id,
          category: p.category,
          snippet: p.text.length > SNIPPET_CHARS ? `${p.text.slice(0, SNIPPET_CHARS)}…` : p.text,
          mode: p.mode || 'in-person',
          closed: Boolean(p.closed),
          createdAt: p.createdAt,
          author: { id: p.author._id, name: p.author.name, avatar: p.author.avatar },
        })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Search failed' });
  }
});

module.exports = router;
