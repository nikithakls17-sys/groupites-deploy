const express = require('express');
const mongoose = require('mongoose');
const Post = require('../models/Post');
const User = require('../models/User');
const CategoryCount = require('../models/CategoryCount');
const auth = require('../middleware/auth');
const { requireSetup } = require('../utils/setup');
const { hiddenUserIds } = require('../utils/blocks');
const { milesBetween, hasCoords, parseDistance, canFilter, withinDistance } = require('../utils/distance');
const { storeImages, deleteImages } = require('../utils/cloudinary');

const router = express.Router();
const { CATEGORIES, MODES } = Post;

const PAGE_SIZE = 10; // posts per "Load more"
const FILTER_BATCH = 50; // posts read at a time while skipping ones outside the distance filter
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

// The feed's search box: every word, in any order, somewhere in the post's text, its author's
// name or their skills & interests. Same rule as the page uses (frontend/src/utils/search.js),
// run here so it also finds posts that aren't loaded yet.
const MAX_SEARCH_WORDS = 6;
const searchWordsOf = (q) =>
  String(q || '').slice(0, 100).trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, MAX_SEARCH_WORDS);
function matchesSearch(post, words) {
  const text = [post.text, post.author?.name, ...(post.author?.interests || [])].filter(Boolean).join(' ').toLowerCase();
  return words.every((w) => text.includes(w));
}

// Where the next page starts: the last post's time and id. Posts added or deleted
// in the meantime can't shift the pages, as they could with "skip the first 10".
const toCursor = (post) => `${post.createdAt.toISOString()}_${post._id}`;
function parseCursor(value) {
  const [time, id] = String(value).split('_');
  const date = new Date(time);
  return mongoose.isValidObjectId(id) && !Number.isNaN(date.getTime()) ? { date, id } : null;
}

// GET /api/posts?category=Tech&distance=city|10|20|...&q=...&cursor=... -> { posts, nextCursor }
// Newest first, PAGE_SIZE at a time, only posts matching q when it's given. nextCursor is null
// when there are no more.
router.get('/', auth, async (req, res) => {
  try {
    const { category } = req.query;
    if (!CATEGORIES.includes(category)) {
      return res.status(400).json({ message: 'Unknown category' });
    }
    const query = { category, author: { $nin: await hiddenUserIds(req.user.id) } }; // not people I blocked or who blocked me
    if (req.query.cursor !== undefined) {
      const cursor = parseCursor(req.query.cursor);
      if (!cursor) return res.status(400).json({ message: 'Invalid cursor' });
      query.$or = [
        { createdAt: { $lt: cursor.date } },
        { createdAt: cursor.date, _id: { $lt: cursor.id } },
      ];
    }
    const ctx = await loadViewer(req, res);
    if (!ctx) return;

    // One extra post tells us whether there's another page. A distance filter or a search skips
    // some posts, so keep reading until we have enough or run out.
    const words = searchWordsOf(req.query.q);
    const keep = (p) => inRange(ctx.viewer, p, ctx.filter) && matchesSearch(p, words);
    const batchSize = ctx.filter.kind === 'any' && words.length === 0 ? PAGE_SIZE + 1 : FILTER_BATCH;
    const found = [];
    for (let skip = 0; found.length <= PAGE_SIZE; skip += batchSize) {
      const batch = await Post.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(batchSize)
        .populate('author', AUTHOR_FIELDS)
        .lean();
      found.push(...batch.filter(keep));
      if (batch.length < batchSize) break;
    }

    const page = found.slice(0, PAGE_SIZE);
    res.json({
      posts: page.map((p) => toPost(p, ctx.viewer)),
      nextCursor: found.length > PAGE_SIZE ? toCursor(page[page.length - 1]) : null,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load posts' });
  }
});

// POST /api/posts  { category, text, images: [dataUrl, ...], mode? }
// The pictures are uploaded to Cloudinary and the post keeps their addresses (utils/cloudinary.js)
router.post('/', auth, requireSetup, async (req, res) => {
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

    let stored;
    try {
      stored = await storeImages(images);
    } catch (err) {
      console.error(err);
      return res.status(502).json({ message: 'Could not upload your pictures. Please try again.' });
    }
    let created;
    try {
      created = await Post.create({ author: req.user.id, category, text, images: stored, mode });
    } catch (err) {
      await deleteImages(stored);
      throw err;
    }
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
