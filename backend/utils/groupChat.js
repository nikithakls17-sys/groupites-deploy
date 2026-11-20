const mongoose = require('mongoose');
const Post = require('../models/Post');
const Interest = require('../models/Interest');

// The socket room for a post's group chat
const roomOf = (postId) => `post:${postId}`;

// Who may use a post's group chat: whoever wrote the post and everyone who pressed Interested.
// Returns the post when this user may, otherwise null.
async function findChatPost(postId, userId) {
  if (!mongoose.isValidObjectId(postId)) return null;
    const post = await Post.findById(postId).select('author closed').lean();
  if (!post) return null;
  if (String(post.author) === String(userId)) return post;
  const interested = await Interest.exists({ post: post._id, user: userId });
  return interested ? post : null;
}

// The ids of every post whose group chat this user belongs to
async function chatPostIdsOf(userId) {
  const [written, interested] = await Promise.all([
    Post.find({ author: userId }).select('_id').lean(),
    Interest.find({ user: userId }).select('post').lean(),
  ]);
  return [...written.map((p) => String(p._id)), ...interested.map((i) => String(i.post))];
}

module.exports = { roomOf, findChatPost, chatPostIdsOf };
