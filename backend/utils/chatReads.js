const mongoose = require('mongoose');
const ChatRead = require('../models/ChatRead');
const GroupMessage = require('../models/GroupMessage');
const Interest = require('../models/Interest');

// Read receipts for group chats ("Seen by …"), used by socket.js and routes/groupChat.js.

// Moves my read mark in a post's chat forward to messageId (never back, so an old tab can't undo it).
// Returns the mark now saved, or null when messageId isn't a message in that chat.
async function markRead(postId, userId, messageId) {
  if (!mongoose.isValidObjectId(postId) || !mongoose.isValidObjectId(messageId)) return null;
  if (!(await GroupMessage.exists({ _id: messageId, post: postId }))) return null;
  const row = await ChatRead.findOneAndUpdate(
    { post: postId, user: userId },
    { $max: { lastRead: new mongoose.Types.ObjectId(String(messageId)) } },
    { upsert: true, returnDocument: 'after' }
  ).lean();
  return row.lastRead;
}

// How far everyone still in the chat (the poster and the people who are Interested) has read:
// [{ user: { id, name }, lastRead }]. Someone who left drops out of "Seen by".
async function readsFor(post) {
  const interested = await Interest.find({ post: post._id }).select('user').lean();
  const members = [post.author, ...interested.map((i) => i.user)];
  const rows = await ChatRead.find({ post: post._id, user: { $in: members } })
    .populate('user', 'name')
    .lean();
  return rows
    .filter((r) => r.user)
    .map((r) => ({ user: { id: r.user._id, name: r.user.name }, lastRead: r.lastRead }));
}

module.exports = { markRead, readsFor };
