const express = require('express');
const mongoose = require('mongoose');
const Post = require('../models/Post');
const User = require('../models/User');
const CategoryCount = require('../models/CategoryCount');
const Comment = require('../models/Comment');
const Reaction = require('../models/Reaction');
const Interest = require('../models/Interest');
const GroupMessage = require('../models/GroupMessage');
const auth = require('../middleware/auth');
const { milesBetween, hasCoords } = require('../utils/distance');
const { storeImages, deleteImages } = require('../utils/cloudinary');
const { isBlockedBetween } = require('../utils/blocks');
const { firstPictureProblem } = require('../utils/pictures');
  const { readPeopleRange } = require('../utils/peopleRange');
const { validate, rules } = require('../middleware/validate');
const { readEventDate } = require('../utils/eventDate');

// Get / edit / delete / close a single post. Mounted on /api/posts AFTER routes/posts.js,
// so its GET /categories and GET / are matched there before GET /:id here.
const router = express.Router();
const { CATEGORIES, MODES } = Post;

// Same limits as POST /api/posts in routes/posts.js
const MAX_TEXT = 2000;
const MAX_IMAGES = 4;
const AUTHOR_FIELDS = 'name city state country lat lng interests verified';

// Same shape as the posts in routes/posts.js, so the frontend can treat them alike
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
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    author: a && {
      id: a._id,
      name: a.name,
      city: a.city,
      state: a.state,
      country: a.country,
      interests: a.interests || [], // skills & interests, so the feed search can match them
      verified: Boolean(a.verified), // "Verified student" badge
      milesAway:
        hasCoords(viewer) && hasCoords(a) ? Math.round(milesBetween(viewer, a)) : null,
    },
  };
}

// Loads the post for an edit/delete/close and checks the logged-in user wrote it.
// Sends the error response itself and returns null when they can't.
async function loadOwnPost(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(404).json({ message: 'Post not found' });
    return null;
  }
  const post = await Post.findById(req.params.id);
  if (!post) {
    res.status(404).json({ message: 'Post not found' });
    return null;
  }
  if (String(post.author) !== String(req.user.id)) {
    res.status(403).json({ message: 'You can only change your own posts' });
    return null;
  }
  return post;
}

// GET /api/posts/:id -> the post, plus place: { lat, lng } for its map pin (null if online)
router.get('/:id', auth, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Post not found' });
    }
    const post = await Post.findById(req.params.id).populate('author', AUTHOR_FIELDS).lean();
    if (!post) return res.status(404).json({ message: 'Post not found' });
    // Blocked either way: answer like a missing post, so the block isn't revealed
    if (post.author && (await isBlockedBetween(req.user.id, post.author._id))) {
      return res.status(404).json({ message: 'Post not found' });
    }

    const viewer = await User.findById(req.user.id).select('lat lng').lean();
    // Where to pin it on the post page: the author's city centre, rounded like the nearby map
    // (only city centres are stored). Online posts have no place.
    const a = post.author;
    const place =
      post.mode !== 'online' && hasCoords(a) ? { lat: Math.round(a.lat * 100) / 100, lng: Math.round(a.lng * 100) / 100 } : null;
    res.json({ ...toPost(post, viewer), place });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load post' });
  }
});

// PUT /api/posts/:id  { category?, text?, images?, mode? } -> only the fields sent change
// images: the post's current picture addresses to keep, plus data URLs for new ones (uploaded
// to Cloudinary). Pictures left out are removed from Cloudinary.
router.put('/:id', auth, validate(rules.editPost), async (req, res) => {
  try {
    const post = await loadOwnPost(req, res);
    if (!post) return;

    const { category, text, images, mode } = req.body;
    const oldCategory = post.category;
    let added = []; // new pictures uploaded by this edit
    let removed = []; // pictures this edit dropped

    if (category !== undefined) {
      if (!CATEGORIES.includes(category)) {
        return res.status(400).json({ message: 'Unknown category' });
      }
      post.category = category;
    }
    if (mode !== undefined) {
      if (!MODES.includes(mode)) {
        return res.status(400).json({ message: 'Choose Online or In Person' });
      }
      post.mode = mode;
    }
    if (req.body.peopleNeededMin !== undefined || req.body.peopleNeededMax !== undefined) {
      const people = readPeopleRange(req.body);
      if (people.error) return res.status(400).json({ message: people.error });
      post.peopleNeededMin = people.min;
      post.peopleNeededMax = people.max;
    }
    if (req.body.eventDate !== undefined) {
      const when = readEventDate(req.body.eventDate, post.eventDate);
      if (when.error) return res.status(400).json({ message: when.error });
      post.eventDate = when.value;
    }
    if (text !== undefined) {
      const trimmed = String(text).trim();
      if (trimmed.length > MAX_TEXT) {
        return res.status(400).json({ message: `Posts can be at most ${MAX_TEXT} characters` });
      }
      post.text = trimmed;
    }
    if (images !== undefined) {
      if (!Array.isArray(images)) {
        return res.status(400).json({ message: 'Images must be a list' });
      }
      if (images.length > MAX_IMAGES) {
        return res.status(400).json({ message: `Add at most ${MAX_IMAGES} pictures` });
      }
      const kept = new Set(post.images);
      const isNewPicture = (img) => !kept.has(img);
      // New pictures: only JPG, PNG and WebP up to 5 MB (utils/pictures.js); kept ones are already saved
      const pictureError = firstPictureProblem(images, (img) => !isNewPicture(img));
      if (pictureError) return res.status(400).json({ message: pictureError });
      if (!post.text && images.length === 0) {
        return res.status(400).json({ message: 'Write something or add a picture' });
      }

      try {
        added = await storeImages(images.filter(isNewPicture));
      } catch (err) {
        console.error(err);
        return res.status(502).json({ message: 'Could not upload your pictures. Please try again.' });
      }
      let next = 0;
      const updatedImages = images.map((img) => (isNewPicture(img) ? added[next++] : img));
      removed = post.images.filter((img) => !updatedImages.includes(img));
      post.images = updatedImages;
    }
    if (!post.text && post.images.length === 0) {
      return res.status(400).json({ message: 'Write something or add a picture' });
    }

    try {
      await post.save();
    } catch (err) {
      await deleteImages(added);
      throw err;
    }
    await CategoryCount.move(oldCategory, post.category);
    await deleteImages(removed);
    const updated = await Post.findById(post._id).populate('author', AUTHOR_FIELDS).lean();
    const viewer = await User.findById(req.user.id).select('lat lng').lean();
    res.json(toPost(updated, viewer));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not update post' });
  }
});

// POST /api/posts/:id/close -> marks the post done (members found or event over)
router.post('/:id/close', auth, validate(rules.postId), async (req, res) => {
  try {
    const post = await loadOwnPost(req, res);
    if (!post) return;

    post.closed = true;
    await post.save();
    const updated = await Post.findById(post._id).populate('author', AUTHOR_FIELDS).lean();
    const viewer = await User.findById(req.user.id).select('lat lng').lean();
    res.json(toPost(updated, viewer));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not close post' });
  }
});

// DELETE /api/posts/:id -> its comments, reactions and Cloudinary pictures go with it
router.delete('/:id', auth, validate(rules.postId), async (req, res) => {
  try {
    const post = await loadOwnPost(req, res);
    if (!post) return;

    await post.deleteOne();
    await CategoryCount.bump(post.category, -1);
    await Promise.all([
       Comment.deleteMany({ post: post._id }),
      Reaction.deleteMany({ post: post._id }),
      Interest.deleteMany({ post: post._id }),
      GroupMessage.deleteMany({ post: post._id }),
      deleteImages(post.images),
    ]);
    res.json({ message: 'Post deleted', id: post._id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not delete post' });
  }
});

module.exports = router;
