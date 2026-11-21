const mongoose = require('mongoose');

// How many posts each card has, kept up to date as posts are added, moved or removed,
// so the Cards page doesn't recount every post on each request.
const categoryCountSchema = new mongoose.Schema({
  category: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
});

const CategoryCount = mongoose.model('CategoryCount', categoryCountSchema);

// Add `delta` (+1 / -1) to a card's count
CategoryCount.bump = (category, delta) =>
  CategoryCount.updateOne({ category }, { $inc: { count: delta } }, { upsert: true });

// One post moved from one card to another
CategoryCount.move = async (from, to) => {
  if (from === to) return;
  await Promise.all([CategoryCount.bump(from, -1), CategoryCount.bump(to, 1)]);
};

// Recount from the posts themselves. Run once when the server starts, so counts are right
// even after posts were added or removed outside the API (seed script, database tools).
CategoryCount.rebuild = async () => {
  const Post = mongoose.model('Post');
  // Only posts everyone can see (not ones held back by moderation)
  const rows = await Post.aggregate([{ $match: Post.VISIBLE }, { $group: { _id: '$category', count: { $sum: 1 } } }]);
  await CategoryCount.deleteMany({});
  if (rows.length) await CategoryCount.insertMany(rows.map((r) => ({ category: r._id, count: r.count })));
};

// { "Tech": 3, ... } with every card in `categories`, 0 when it has no posts
CategoryCount.asObject = async (categories) => {
  const rows = await CategoryCount.find().lean();
  const counts = Object.fromEntries(categories.map((c) => [c, 0]));
  rows.forEach((r) => {
    if (r.category in counts) counts[r.category] = Math.max(0, r.count);
  });
  return counts;
};

module.exports = CategoryCount;
