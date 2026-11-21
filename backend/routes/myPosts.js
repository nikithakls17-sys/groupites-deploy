const express = require('express');
const Post = require('../models/Post');
const auth = require('../middleware/auth');
const { thumbnailOf } = require('../utils/cloudinary');
const { toCursor, parseCursor, olderThan } = require('../utils/paging');

// "My Posts" on Home: everything I've posted, open and closed, newest first, a few at a time.
// Mounted on /api/posts/mine BEFORE routes/postEdits.js, so "mine" isn't read as a post id there.
const router = express.Router();

const PAGE_SIZE = 5;
const SNIPPET_CHARS = 160;

// GET /api/posts/mine?cursor=... ->
//   { posts: [{ id, category, snippet, mode, closed, createdAt, picture }], nextCursor }
router.get('/', auth, async (req, res) => {
  try {
    const query = { author: req.user.id };
    if (req.query.cursor !== undefined) {
      const cursor = parseCursor(req.query.cursor);
      if (!cursor) return res.status(400).json({ message: 'Invalid cursor' });
      Object.assign(query, olderThan(cursor));
    }

    // One extra post tells us whether there's another page; only the first picture is read
    const found = await Post.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(PAGE_SIZE + 1)
      .select({ category: 1, text: 1, mode: 1, closed: 1, createdAt: 1, status: 1, images: { $slice: 1 } })
      .lean();
    const page = found.slice(0, PAGE_SIZE);

    res.json({
      posts: page.map((p) => {
        const text = p.text || '';
        return {
          id: p._id,
          category: p.category,
          snippet: text.length > SNIPPET_CHARS ? `${text.slice(0, SNIPPET_CHARS)}…` : text,
          mode: p.mode || 'in-person', // older posts have no mode
          closed: Boolean(p.closed),
          status: p.status || 'live', // pending = waiting for review, rejected = not approved
          createdAt: p.createdAt,
          picture: thumbnailOf(p.images),
        };
      }),
      nextCursor: found.length > PAGE_SIZE ? toCursor(page[page.length - 1]) : null,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load your posts' });
  }
});

module.exports = router;
