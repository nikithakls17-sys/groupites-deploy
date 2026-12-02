const express = require('express');
const Notification = require('../models/Notification');
const mongoose = require('mongoose');
const Post = require('../models/Post');
const User = require('../models/User');
const CategoryCount = require('../models/CategoryCount');
const Comment = require('../models/Comment');
const Reaction = require('../models/Reaction');
const Interest = require('../models/Interest');
const GroupMessage = require('../models/GroupMessage');
const ChatRead = require('../models/ChatRead');
const auth = require('../middleware/auth');
const { milesBetween, hasCoords } = require('../utils/distance');
const { storeImagesChecked, deleteImages } = require('../utils/cloudinary');
const { moderateText } = require('../utils/moderation');
const { isAdmin } = require('../utils/admin');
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
const AUTHOR_FIELDS = 'name city state country lat lng interests verified figure demo';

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
    campusEvent: post.campusEvent?.title
      ? { id: post.campusEvent.id, title: post.campusEvent.title, start: post.campusEvent.start, allDay: Boolean(post.campusEvent.allDay), location: post.campusEvent.location || '', timezone: post.campusEvent.timezone || '' }
      : null, // "Go together": the campus event it's about
    status: post.status || 'live', // pending / rejected posts are only shown to their author and admins
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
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

    const viewer = await User.findById(req.user.id).select('lat lng email emailBeforeVerify role').lean();
    // Held back by moderation: only its author and admins can open it
    const live = !post.status || post.status === 'live';
    if (!live && String(post.author?._id) !== String(req.user.id) && !isAdmin(viewer)) {
      return res.status(404).json({ message: 'Post not found' });
    }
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
    const wasLive = !post.status || post.status === 'live';
    const oldText = post.text;
    let imagesPending = Boolean(post.moderation?.imagesPending);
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
    // Changed text is checked again (and a post whose last check failed gets another try)
    let textCheck = { verdict: 'allowed', by: post.moderation?.by || '' };
    if (post.text !== oldText || (post.status === 'pending' && post.moderation?.by === 'check-failed')) {
      textCheck = await moderateText(post.text);
      if (textCheck.verdict === 'rejected') {
        return res.status(400).json({ code: 'POST_REJECTED', categories: textCheck.categories, message: textCheck.reason });
      }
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
        const checked = await storeImagesChecked(images.filter(isNewPicture));
        if (checked.verdict === 'rejected') return res.status(400).json({ code: 'POST_REJECTED', message: checked.reason });
        added = checked.urls;
        if (checked.verdict === 'pending') imagesPending = true;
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

    // New moderation state. A post an admin rejected goes back to them for another look.
    if (post.images.length === 0) imagesPending = false;
    const textPending = textCheck.verdict === 'pending';
    const nowStatus = post.status === 'rejected' ? 'pending' : textPending || imagesPending ? 'pending' : 'live';
    post.status = nowStatus;
    post.moderation = {
      ...(post.moderation?.toObject?.() || post.moderation || {}),
      by: textPending ? 'check-failed' : textCheck.by || 'edited',
      reason: [textPending ? 'The automatic check did not finish' : '', imagesPending ? 'Pictures need a quick review' : ''].filter(Boolean).join('. ') || (nowStatus === 'pending' ? 'Edited after an admin review' : ''),
      imagesPending,
      checkedAt: new Date(),
    };

    try {
      await post.save();
    } catch (err) {
      await deleteImages(added);
      throw err;
    }
    // Card counts only include live posts
    const nowLive = nowStatus === 'live';
    if (wasLive && nowLive) await CategoryCount.move(oldCategory, post.category);
    else if (wasLive) await CategoryCount.bump(oldCategory, -1);
    else if (nowLive) await CategoryCount.bump(post.category, 1);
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
    if (!post.status || post.status === 'live') await CategoryCount.bump(post.category, -1);
    await Promise.all([
       Comment.deleteMany({ post: post._id }),
      Reaction.deleteMany({ post: post._id }),
      Interest.deleteMany({ post: post._id }),
      Notification.deleteMany({ post: post._id }), // "fits your skills", "new post from a connection"...
      GroupMessage.deleteMany({ post: post._id }),
      ChatRead.deleteMany({ post: post._id }),
      deleteImages(post.images),
    ]);
    res.json({ message: 'Post deleted', id: post._id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not delete post' });
  }
});

module.exports = router;
