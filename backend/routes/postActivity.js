const express = require('express');
const mongoose = require('mongoose');
const Post = require('../models/Post');
const Comment = require('../models/Comment');
const Reaction = require('../models/Reaction');
const auth = require('../middleware/auth');
const { requireSetup } = require('../utils/setup');
const { validate, rules } = require('../middleware/validate');

// Reactions and comments on posts. Mounted on /api/posts BEFORE routes/postEdits.js,
// so GET /activity here isn't read as GET /:id there.
const router = express.Router();
const { REACTIONS } = Reaction;

const MAX_COMMENT = 1000;
const MAX_COMMENTS_SHOWN = 200; // the newest ones, same cap as the feed
const MAX_ACTIVITY_IDS = 200;
const HEX_ID = /^[0-9a-f]{24}$/;

const toComment = (c) => ({
  id: c._id,
  text: c.text,
  createdAt: c.createdAt,
  author: c.author && { id: c.author._id, name: c.author.name },
});

// Returns the post's id, or sends a 404 and returns null if there's no such post
async function findPostId(req, res) {
  const found = mongoose.isValidObjectId(req.params.id) && (await Post.exists({ _id: req.params.id, ...Post.VISIBLE })); // not pending posts
  if (!found) {
    res.status(404).json({ message: 'Post not found' });
    return null;
  }
  return String(found._id);
}

// { [postId]: { reactions: { funny: 2, ... }, myReaction: 'funny' | null, comments: 3 } }
async function loadActivity(postIds, userId) {
  const ids = postIds.map((id) => new mongoose.Types.ObjectId(id));
  const [reactionCounts, commentCounts, mine] = await Promise.all([
    Reaction.aggregate([
      { $match: { post: { $in: ids } } },
      { $group: { _id: { post: '$post', kind: '$kind' }, count: { $sum: 1 } } },
    ]),
    Comment.aggregate([
      { $match: { post: { $in: ids } } },
      { $group: { _id: '$post', count: { $sum: 1 } } },
    ]),
    Reaction.find({ post: { $in: ids }, user: userId }).select('post kind').lean(),
  ]);

  const activity = Object.fromEntries(
    postIds.map((id) => [id, { reactions: {}, myReaction: null, comments: 0 }])
  );
  reactionCounts.forEach(({ _id, count }) => {
    activity[String(_id.post)].reactions[_id.kind] = count;
  });
  commentCounts.forEach(({ _id, count }) => {
    activity[String(_id)].comments = count;
  });
  mine.forEach((r) => {
    activity[String(r.post)].myReaction = r.kind;
  });
  return activity;
}

// GET /api/posts/activity?ids=a,b,c -> reaction and comment counts for a page of posts
router.get('/activity', auth, async (req, res) => {
  try {
    const parts = String(req.query.ids || '').split(',').map((id) => id.trim().toLowerCase());
    const ids = [...new Set(parts.filter((id) => HEX_ID.test(id)))];
    if (ids.length > MAX_ACTIVITY_IDS) {
      return res.status(400).json({ message: `Ask for at most ${MAX_ACTIVITY_IDS} posts` });
    }
    res.json(await loadActivity(ids, req.user.id));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load reactions and comments' });
  }
});

// PUT /api/posts/:id/reaction  { kind } -> sets or switches my reaction (never a duplicate)
router.put('/:id/reaction', auth, validate(rules.reaction), requireSetup, async (req, res) => {
  try {
    const { kind } = req.body;
    if (!REACTIONS.includes(kind)) {
      return res.status(400).json({ message: 'Unknown reaction' });
    }
    const postId = await findPostId(req, res);
    if (!postId) return;

    await Reaction.updateOne({ post: postId, user: req.user.id }, { $set: { kind } }, { upsert: true });
    res.json((await loadActivity([postId], req.user.id))[postId]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not save reaction' });
  }
});

// DELETE /api/posts/:id/reaction -> removes my reaction
router.delete('/:id/reaction', auth, validate(rules.postId), async (req, res) => {
  try {
    const postId = await findPostId(req, res);
    if (!postId) return;

    await Reaction.deleteOne({ post: postId, user: req.user.id });
    res.json((await loadActivity([postId], req.user.id))[postId]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not remove reaction' });
  }
});

// GET /api/posts/:id/comments -> { comments: [oldest first], total }
router.get('/:id/comments', auth, async (req, res) => {
  try {
    const postId = await findPostId(req, res);
    if (!postId) return;

    const [newest, total] = await Promise.all([
      Comment.find({ post: postId })
        .sort({ createdAt: -1 })
        .limit(MAX_COMMENTS_SHOWN)
        .populate('author', 'name')
        .lean(),
      Comment.countDocuments({ post: postId }),
    ]);
    res.json({ comments: newest.reverse().map(toComment), total });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load comments' });
  }
});

// POST /api/posts/:id/comments  { text }
router.post('/:id/comments', auth, validate(rules.comment), requireSetup, async (req, res) => {
  try {
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    if (!text) {
      return res.status(400).json({ message: 'Write a comment first' });
    }
    if (text.length > MAX_COMMENT) {
      return res.status(400).json({ message: `Comments can be at most ${MAX_COMMENT} characters` });
    }
    const postId = await findPostId(req, res);
    if (!postId) return;

    const created = await Comment.create({ post: postId, author: req.user.id, text });
    await created.populate('author', 'name');
    res.status(201).json(toComment(created));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not add comment' });
  }
});

// DELETE /api/posts/:id/comments/:commentId -> only whoever wrote the comment
router.delete('/:id/comments/:commentId', auth, validate(rules.deleteComment), async (req, res) => {
  try {
    const { id, commentId } = req.params;
    if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(commentId)) {
      return res.status(404).json({ message: 'Comment not found' });
    }
    const comment = await Comment.findOne({ _id: commentId, post: id });
    if (!comment) return res.status(404).json({ message: 'Comment not found' });
    if (String(comment.author) !== String(req.user.id)) {
      return res.status(403).json({ message: 'You can only delete your own comments' });
    }

    await comment.deleteOne();
    res.json({ message: 'Comment deleted', id: comment._id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not delete comment' });
  }
});

module.exports = router;
