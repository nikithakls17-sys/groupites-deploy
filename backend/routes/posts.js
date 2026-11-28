const express = require('express');
const mongoose = require('mongoose');
const Post = require('../models/Post');
const User = require('../models/User');
const CategoryCount = require('../models/CategoryCount');
const auth = require('../middleware/auth');
const { requireSetup } = require('../utils/setup');
const { hiddenUserIds } = require('../utils/blocks');
const { milesBetween, hasCoords, parseDistance, canFilter, withinDistance } = require('../utils/distance');
const { storeImagesChecked, deleteImages } = require('../utils/cloudinary');
const { moderateText } = require('../utils/moderation');
const { spotForNewPost } = require('../utils/mapPlaces');
const { notifyNewPostLater } = require('../utils/notify');
const { firstPictureProblem } = require('../utils/pictures');
const { toCursor, parseCursor, olderThan } = require('../utils/paging');
const Interest = require('../models/Interest');
  const { readPeopleRange } = require('../utils/peopleRange');
const { validate, rules } = require('../middleware/validate');
const { requireVerified } = require('../utils/verification');
const { readEventDate } = require('../utils/eventDate');
const CampusEvent = require('../models/CampusEvent');
const University = require('../models/University');

const router = express.Router();
const { CATEGORIES, MODES } = Post;

const PAGE_SIZE = 10; // posts per "Load more"
const FILTER_BATCH = 50; // posts read at a time while skipping ones outside the distance filter
const MAX_IMAGES = 4;
const AUTHOR_FIELDS = 'name city state country lat lng interests verified figure demo';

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
       peopleNeededMin: post.peopleNeededMin ?? null,
       peopleNeededMax: post.peopleNeededMax ?? null,
    eventDate: post.eventDate ?? null,
    campusEvent: post.campusEvent?.title
      ? { id: post.campusEvent.id, title: post.campusEvent.title, start: post.campusEvent.start, allDay: Boolean(post.campusEvent.allDay), location: post.campusEvent.location || '', timezone: post.campusEvent.timezone || '' }
      : null, // "Go together": the campus event it's about
    status: post.status || 'live', // pending posts are only shown to their author
    createdAt: post.createdAt,
    author: a && {
      id: a._id,
      name: a.name,
      city: a.city,
      state: a.state,
      country: a.country,
      interests: a.interests || [], // skills & interests, so the feed search can match them
      verified: Boolean(a.verified), demo: Boolean(a.demo), // "Verified student" badge
      figure: a.figure || null, // stick figure character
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
    const posts = await Post.find(Post.VISIBLE).select('category author mode').populate('author', AUTHOR_FIELDS).lean();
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
const SORTS = ['newest', 'interested', 'nearest'];
const MAX_RANKED = 300; // posts ranked at a time when not sorting by newest

// "Most Interested" and "Nearest" can't page by date, so rank up to MAX_RANKED matching posts
// and page through them with a cursor like "rank:20".
async function rankedPage({ query, sort, viewer, keep, cursor }) {
  let offset = 0;
  if (cursor !== undefined) {
    const m = /^rank:(\d{1,4})$/.exec(String(cursor));
    if (!m) return { status: 400, error: { message: 'Invalid cursor' } };
    offset = Number(m[1]);
  }
  if (sort === 'nearest' && !hasCoords(viewer)) {
    return {
      status: 400,
      error: { code: 'NO_LOCATION', message: 'Add your city on your Profile to sort by nearest.' },
    };
  }

  const found = (
    await Post.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(MAX_RANKED)
      .populate('author', AUTHOR_FIELDS)
      .lean()
  ).filter(keep); // newest first, which also breaks ties below

  let ranked;
  if (sort === 'interested') {
    const rows = await Interest.aggregate([
      { $match: { post: { $in: found.map((p) => p._id) } } },
      { $group: { _id: '$post', count: { $sum: 1 } } },
    ]);
    const counts = new Map(rows.map((row) => [String(row._id), row.count]));
    const countOf = (p) => counts.get(String(p._id)) || 0;
    ranked = [...found].sort((a, b) => countOf(b) - countOf(a));
  } else {
    // Closest first; online posts and authors without a location go last
    const milesOf = (p) =>
      p.mode === 'online' || !hasCoords(p.author) ? Infinity : milesBetween(viewer, p.author);
    ranked = [...found].sort((a, b) => {
      const da = milesOf(a);
      const db = milesOf(b);
      return da === db ? 0 : da < db ? -1 : 1;
    });
  }

  const next = offset + PAGE_SIZE;
  return {
    posts: ranked.slice(offset, next).map((p) => toPost(p, viewer)),
    nextCursor: next < ranked.length ? `rank:${next}` : null,
  };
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
        const sort = req.query.sort === undefined ? 'newest' : req.query.sort;
    if (!SORTS.includes(sort)) return res.status(400).json({ message: 'Unknown sort' });
    // Closed posts (members found or event over) aren't shown in the feed
    // Not people I blocked or who blocked me, and not posts held back by moderation
    const query = { category, closed: { $ne: true }, author: { $nin: await hiddenUserIds(req.user.id) }, ...Post.VISIBLE };
        if (sort === 'newest' && req.query.cursor !== undefined) {
      const cursor = parseCursor(req.query.cursor);
      if (!cursor) return res.status(400).json({ message: 'Invalid cursor' });
      Object.assign(query, olderThan(cursor));
    }
    const ctx = await loadViewer(req, res);
    if (!ctx) return;

    // One extra post tells us whether there's another page. A distance filter or a search skips
    // some posts, so keep reading until we have enough or run out.
    const words = searchWordsOf(req.query.q);
    const keep = (p) => inRange(ctx.viewer, p, ctx.filter) && matchesSearch(p, words);
        if (sort !== 'newest') {
      const ranked = await rankedPage({ query, sort, viewer: ctx.viewer, keep, cursor: req.query.cursor });
      if (ranked.error) return res.status(ranked.status).json(ranked.error);
      return res.json({ posts: ranked.posts, nextCursor: ranked.nextCursor });
    }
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
// Only verified students can post (utils/verification.js); everyone else can still browse
router.post('/', auth, validate(rules.createPost), requireSetup, requireVerified, async (req, res) => {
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
           const people = readPeopleRange(req.body);
       if (people.error) return res.status(400).json({ message: people.error });
    const when = readEventDate(req.body.eventDate);
    if (when.error) return res.status(400).json({ message: when.error });

    // "Go together": only events from my own university's calendar can be tagged
    let campusEvent;
    if (req.body.campusEventId) {
      const [event, me] = await Promise.all([
        CampusEvent.findById(req.body.campusEventId).lean(),
        User.findById(req.user.id).select('verified universityDomain').lean(),
      ]);
      if (!event) return res.status(400).json({ message: 'That campus event is no longer on the calendar' });
      if (!me?.verified || event.domain !== me.universityDomain) {
        return res.status(403).json({ message: 'You can only plan to go to events at your own university' });
      }
      const eventUni = await University.findOne({ domain: event.domain }).select('timezone').lean();
      campusEvent = { id: event._id, title: event.title, start: event.start, allDay: Boolean(event.allDay), location: event.location || '', domain: event.domain, timezone: eventUni?.timezone || '' };
      if (!when.value && !event.allDay && event.start > new Date()) when.value = event.start;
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
    // Only JPG, PNG and WebP up to 5 MB (utils/pictures.js)
    const pictureError = firstPictureProblem(images);
    if (pictureError) return res.status(400).json({ message: pictureError });

    // Content moderation: words list + AI on the text (utils/moderation.js)
    const textCheck = await moderateText(text);
    if (textCheck.verdict === 'rejected') {
      return res.status(400).json({ code: 'POST_REJECTED', categories: textCheck.categories, message: textCheck.reason });
    }

    // Pictures are uploaded and checked by Cloudinary's moderation together (utils/cloudinary.js)
    let pictures;
    try {
      pictures = await storeImagesChecked(images);
    } catch (err) {
      console.error(err);
      return res.status(502).json({ message: 'Could not upload your pictures. Please try again.' });
    }
    if (pictures.verdict === 'rejected') return res.status(400).json({ code: 'POST_REJECTED', message: pictures.reason });
    const stored = pictures.urls;

    // Held back when the AI check failed / timed out or pictures still need a human look
    const pending = textCheck.verdict === 'pending' || pictures.verdict === 'pending';
    let created;
    try {
      // Map spot (in person only): near where they are now, or near their city centre; never exact
      const newId = new mongoose.Types.ObjectId();
      const poster = await User.findById(req.user.id).select('lat lng').lean();
      const here = req.body.here && { lat: Number(req.body.here.lat), lng: Number(req.body.here.lng) };
      const location = mode === 'online' ? undefined : spotForNewPost(newId, poster, here) || undefined;
            created = await Post.create({
        _id: newId, location,
        author: req.user.id, category, text, images: stored, mode,
        peopleNeededMin: people.min, peopleNeededMax: people.max,
        eventDate: when.value,
        campusEvent,
        status: pending ? 'pending' : 'live',
        moderation: {
          by: textCheck.verdict === 'pending' ? 'check-failed' : textCheck.by,
          reason: [textCheck.verdict === 'pending' ? textCheck.reason : '', pictures.verdict === 'pending' ? pictures.reason : ''].filter(Boolean).join('. '),
          imagesPending: pictures.verdict === 'pending',
          checkedAt: new Date(),
        },
      });
    } catch (err) {
      await deleteImages(stored);
      throw err;
    }
    if (!pending) await CategoryCount.bump(category, 1); // card counts only include live posts
    if (!pending) notifyNewPostLater(req.app.get('io'), created); // connections + people whose skills fit
    const post = await Post.findById(created._id).populate('author', AUTHOR_FIELDS).lean();
    const viewer = await User.findById(req.user.id).select('lat lng').lean();
    res.status(201).json({
      ...toPost(post, viewer),
      ...(pending && { notice: 'Thanks! Your post is waiting for a quick review and will show up once it’s approved.' }),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not create post' });
  }
});

module.exports = router;
module.exports.toPost = toPost;
module.exports.AUTHOR_FIELDS = AUTHOR_FIELDS;
