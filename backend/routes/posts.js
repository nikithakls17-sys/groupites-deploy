const express = require('express');
const Post = require('../models/Post');
const User = require('../models/User');
const CategoryCount = require('../models/CategoryCount');
const auth = require('../middleware/auth');
const { hiddenUserIds } = require('../utils/blocks');
const { milesBetween, hasCoords, parseDistance, canFilter, withinDistance } = require('../utils/distance');

const router = express.Router();
const { CATEGORIES, MODES } = Post;

const MAX_IMAGES = 4;
const MAX_IMAGE_CHARS = 2 * 1024 * 1024; // ~1.5 MB image as base64
const IMAGE_DATA_URL = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const AUTHOR_FIELDS = 'name city state country lat lng interests';

// Loads the viewer and checks they can use the requested distance filter.
// Sends the error response itself and returns null when they can't.
async function loadViewer(req, res) {
  const viewer = await User.findById(req.user.id).select('city state country lat lng').lean();
  if (!viewer) {
    res.status(401).json({ message: 'User not found' });
    return null;
  }
  const filter = parseDistance(req.query.distance);
  if (!canFilter(viewer, filter)) {
    res.status(400).json({
      code: 'NO_LOCATION',
      message: 'Add your city on your Profile to filter by distance.',
    });
    return null;
  }
  return { viewer, filter };
}

// Online posts aren't tied to a place, so distance filters always let them through
const inRange = (viewer, post, filter) =>
  post.mode === 'online' || withinDistance(viewer, post.author, filter);

// What the frontend sees for each post's author (no email, no raw coords)
function toPost(post, viewer) {
  const a = post.author;
  return {
    id: post._id,
    category: post.category,
    text: post.text,
    images: post.images,
    closed: Boolean(post.closed),
    mode: post.mode || 'in-person', // older posts have no mode
    createdAt: post.createdAt,
    author: a && {
      id: a._id,
      name: a.name,
      city: a.city,
      state: a.state,
      country: a.country,
      interests: a.interests || [], // skills & interests, so the feed search can match them
      milesAway:
        hasCoords(viewer) && hasCoords(a) ? Math.round(milesBetween(viewer, a)) : null,
    },
  };
}

// GET /api/posts/categories?distance=city|10|20|... -> { "Tech": 3, ... }
router.get('/categories', auth, async (req, res) => {
  try {
    const ctx = await loadViewer(req, res);
    if (!ctx) return;

    // No distance filter: the stored counts are the answer
    if (ctx.filter.kind === 'any') return res.json(await CategoryCount.asObject(CATEGORIES));

    // Distance filters depend on where the viewer lives, so those are counted per request
    const posts = await Post.find().select('category author mode').populate('author', AUTHOR_FIELDS).lean();
    const counts = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
    posts.forEach((p) => {
      if (p.category in counts && inRange(ctx.viewer, p, ctx.filter)) counts[p.category] += 1;
    });
    res.json(counts);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load categories' });
  }
});

// GET /api/posts?category=Tech&distance=city|10|20|... -> newest first
router.get('/', auth, async (req, res) => {
  try {
    const { category } = req.query;
    if (!CATEGORIES.includes(category)) {
      return res.status(400).json({ message: 'Unknown category' });
    }
    const ctx = await loadViewer(req, res);
    if (!ctx) return;

    const hidden = await hiddenUserIds(req.user.id);
    const posts = await Post.find({ category, author: { $nin: hidden } })
      .sort({ createdAt: -1 })
      .limit(200)
      .populate('author', AUTHOR_FIELDS)
      .lean();

    res.json(
      posts
        .filter((p) => inRange(ctx.viewer, p, ctx.filter))
        .map((p) => toPost(p, ctx.viewer))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load posts' });
  }
});

// POST /api/posts  { category, text, images: [dataUrl, ...], mode? }
router.post('/', auth, async (req, res) => {
  try {
    const { category } = req.body;
    const text = String(req.body.text || '').trim();
    const images = Array.isArray(req.body.images) ? req.body.images : [];
    const mode = req.body.mode ?? 'in-person';

    if (!CATEGORIES.includes(category)) {
      return res.status(400).json({ message: 'Unknown category' });
    }
    if (!MODES.includes(mode)) {
      return res.status(400).json({ message: 'Choose Online or In Person' });
    }
    if (!text && images.length === 0) {
      return res.status(400).json({ message: 'Write something or add a picture' });
    }
    if (text.length > 2000) {
      return res.status(400).json({ message: 'Posts can be at most 2000 characters' });
    }
    if (images.length > MAX_IMAGES) {
      return res.status(400).json({ message: `Add at most ${MAX_IMAGES} pictures` });
    }
    if (images.some((img) => typeof img !== 'string' || img.length > MAX_IMAGE_CHARS || !IMAGE_DATA_URL.test(img))) {
      return res.status(400).json({ message: 'Pictures must be PNG, JPEG, WebP or GIF under 1.5 MB' });
    }

    const created = await Post.create({ author: req.user.id, category, text, images, mode });
    await CategoryCount.bump(category, 1);
    const post = await Post.findById(created._id).populate('author', AUTHOR_FIELDS).lean();
    const viewer = await User.findById(req.user.id).select('lat lng').lean();
    res.status(201).json(toPost(post, viewer));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not create post' });
  }
});

module.exports = router;
