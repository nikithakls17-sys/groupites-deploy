const express = require('express');
const Post = require('../models/Post');
const User = require('../models/User');
const Tag = require('../models/Tag');
const Certification = require('../models/Certification');
const auth = require('../middleware/auth');
const { hiddenUserIds } = require('../utils/blocks');
const { milesBetween, hasCoords, parseDistance, canFilter, withinDistance } = require('../utils/distance');

// Backs the Find page. Blocked people (either way) and their posts are always left out.
const router = express.Router();
const { CATEGORIES, MODES } = Post;

const MAX_RESULTS = 20;
const MAX_WORDS = 6;
const SNIPPET_CHARS = 200;
const DAY_MS = 24 * 60 * 60 * 1000;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRegexes = (text) =>
  String(text || '')
    .trim()
    .slice(0, 100)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_WORDS)
    .map((w) => new RegExp(escapeRegex(w), 'i'));
const sameText = (a = '', b = '') => a.trim().toLowerCase() === b.trim().toLowerCase();
const exactRegex = (text) => new RegExp(`^${escapeRegex(text.trim())}$`, 'i');

// Cards for "fun things to do": everything except Tech, Study Groups, Reading & Learning,
// Business & Leadership and Writing & Communication
const FUN_CARDS = [
  'Arts & Crafts',
  'Music',
  'Performing Arts',
  'Sports & Fitness',
  'Outdoors',
  'Gaming',
  'Food & Cooking',
  'Travel & Culture',
  'Volunteering',
  'Entertainment',
].filter((c) => CATEGORIES.includes(c));
const FUN_DAYS = 3; // "right now" = posted in the last 3 days and still open
const FUN_MILES = 10;

const VIEWER_FIELDS = 'city state country lat lng university';
const AUTHOR_FIELDS = 'name avatar city state country lat lng university verified';

// Where a post's author is, said from the viewer's side
function whereText(viewer, post) {
  const a = post.author;
  if (post.mode === 'online') return 'Online';
  if (viewer.university && sameText(viewer.university, a.university)) return 'At your university';
  if (hasCoords(viewer) && hasCoords(a)) return `${Math.round(milesBetween(viewer, a))} mi away`;
  return [a.city, a.state].filter(Boolean).join(', ');
}

const toPostResult = (viewer) => (p) => ({
  id: p._id,
  category: p.category,
  snippet: p.text.length > SNIPPET_CHARS ? `${p.text.slice(0, SNIPPET_CHARS)}…` : p.text,
  mode: p.mode || 'in-person',
  closed: Boolean(p.closed),
  createdAt: p.createdAt,
  where: whereText(viewer, p),
  author: { id: p.author._id, name: p.author.name, avatar: p.author.avatar, verified: Boolean(p.author.verified) },
});

// Skills each person has a certification for: { userId: ["Guitar", ...] }
async function certifiedSkillsOf(userIds) {
  const certs = await Certification.find({ user: { $in: userIds }, skill: { $ne: '' } })
    .select('user skill')
    .lean();
  const byUser = {};
  certs.forEach((c) => {
    const list = (byUser[String(c.user)] ||= []);
    if (!list.some((s) => sameText(s, c.skill))) list.push(c.skill);
  });
  return byUser;
}

// Skills & interests that belong to a card, as saved on profiles (labels)
async function tagLabelsForCard(card) {
  const tags = await Tag.find({ categories: card }).select('label').lean();
  return tags.map((t) => t.label);
}

// GET /api/search
//   q          keywords; every word has to match somewhere
//   type       all | people | posts
//   tag        a skill or interest, e.g. "guitar"
//   tagKind    any | skill | interest. A skill is a tag the person has a certification for.
//   certified  1 = only people with at least one certification (for `tag` when given)
//   card       a card name: people whose tags fall under it, posts in it
//   mode       online | in-person (posts)
//   open       1 = hide closed posts
//   university 1 = only people / posts from my university
//   distance   any | city | miles, like the feeds
// -> { people: [...], posts: [...] }
router.get('/', auth, async (req, res) => {
  try {
    const type = ['people', 'posts'].includes(req.query.type) ? req.query.type : 'all';
    const words = wordRegexes(req.query.q);
    const tag = String(req.query.tag || '').trim().slice(0, 60);
    const tagKind = ['skill', 'interest'].includes(req.query.tagKind) ? req.query.tagKind : 'any';
    const certifiedOnly = req.query.certified === '1';
    const card = CATEGORIES.includes(req.query.card) ? req.query.card : '';
    const mode = MODES.includes(req.query.mode) ? req.query.mode : '';
    const openOnly = req.query.open === '1';
    const uniOnly = req.query.university === '1';
    const filter = parseDistance(req.query.distance);

    const viewer = await User.findById(req.user.id).select(VIEWER_FIELDS).lean();
    if (!viewer) return res.status(401).json({ message: 'User not found' });
    if (uniOnly && !viewer.university) {
      return res.status(400).json({ code: 'NO_UNIVERSITY', message: 'Add your university on your Profile first.' });
    }
    if (!canFilter(viewer, filter)) {
      return res.status(400).json({ code: 'NO_LOCATION', message: 'Add your city on your Profile to filter by distance.' });
    }

    // Need something to search by, or the results would just be everyone
    const anyFilter = words.length || tag || certifiedOnly || card || mode || uniOnly || filter.kind !== 'any';
    if (!anyFilter) return res.json({ people: [], posts: [] });

    const hidden = await hiddenUserIds(req.user.id);
    const tagRx = tag ? new RegExp(escapeRegex(tag), 'i') : null;

    // People whose certifications back up the tag (or have any, when no tag)
    let certifiedIds = null;
    if (tagKind !== 'any' || certifiedOnly) {
      const certQuery = { skill: tagRx || { $ne: '' } };
      certifiedIds = (await Certification.distinct('user', certQuery)).map(String);
    }

    const people = [];
    if (type !== 'posts') {
      const and = [{ _id: { $nin: [req.user.id, ...hidden] } }];
      words.forEach((rx) =>
        and.push({ $or: [{ name: rx }, { interests: rx }, { city: rx }, { state: rx }, { university: rx }] })
      );
      if (tagRx) and.push({ interests: tagRx });
      if (tagKind === 'skill' || certifiedOnly) and.push({ _id: { $in: certifiedIds } });
      if (tagKind === 'interest') and.push({ _id: { $nin: certifiedIds } }); // lists it, not certified
      if (card) and.push({ interests: { $in: (await tagLabelsForCard(card)).map(exactRegex) } });
      if (uniOnly) and.push({ university: exactRegex(viewer.university) });

      const found = await User.find({ $and: and })
        .select('name avatar city state country lat lng university interests verified')
        .limit(filter.kind === 'any' ? MAX_RESULTS : 200)
        .lean();
      const inRange = found.filter((u) => withinDistance(viewer, u, filter)).slice(0, MAX_RESULTS);
      const certified = await certifiedSkillsOf(inRange.map((u) => u._id));
      inRange.forEach((u) =>
        people.push({
          id: u._id,
          name: u.name,
          avatar: u.avatar,
          place: [u.city, u.state].filter(Boolean).join(', '),
          university: u.university || '',
          verified: Boolean(u.verified),
          interests: u.interests || [],
          certifiedSkills: certified[String(u._id)] || [],
        })
      );
    }

    const posts = [];
    if (type !== 'people') {
      const and = [{ author: { $nin: hidden } }];
      // Each keyword can match the post's text, its card, or the author's name
      const authorsPerWord = await Promise.all(
        words.map((rx) => User.find({ name: rx }).select('_id').limit(200).lean())
      );
      words.forEach((rx, i) =>
        and.push({ $or: [{ text: rx }, { category: rx }, { author: { $in: authorsPerWord[i].map((u) => u._id) } }] })
      );
      // A tag matches posts that mention it or are by someone with that skill / interest
      if (tagRx) {
        const tagAuthors = { interests: tagRx };
        if (tagKind === 'skill') tagAuthors._id = { $in: certifiedIds };
        const authorIds = (await User.find(tagAuthors).select('_id').limit(500).lean()).map((u) => u._id);
        and.push(tagKind === 'skill' ? { author: { $in: authorIds } } : { $or: [{ text: tagRx }, { author: { $in: authorIds } }] });
      } else if (certifiedOnly) {
        and.push({ author: { $in: certifiedIds } });
      }
      if (card) and.push({ category: card });
      if (mode) and.push(mode === 'online' ? { mode: 'online' } : { mode: { $ne: 'online' } });
      if (openOnly) and.push({ closed: { $ne: true } });
      if (uniOnly) {
        const classmates = await User.find({ university: exactRegex(viewer.university) }).select('_id').lean();
        and.push({ author: { $in: classmates.map((u) => u._id) } });
      }

      const found = await Post.find({ $and: and })
        .sort({ createdAt: -1 })
        .limit(filter.kind === 'any' ? MAX_RESULTS : 200)
        .select('category text mode closed createdAt author') // not images: they're big
        .populate('author', AUTHOR_FIELDS)
        .lean();
      found
        .filter((p) => p.author && (p.mode === 'online' || withinDistance(viewer, p.author, filter)))
        .slice(0, MAX_RESULTS)
        .forEach((p) => posts.push(toPostResult(viewer)(p)));
    }

    res.json({ people, posts });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Search failed' });
  }
});

// GET /api/search/fun-now -> { posts, university, cards }
// "Find fun things to do around me right now": open in-person posts from the last few days
// in the fun cards, by people at my university or within FUN_MILES miles (or in my city).
router.get('/fun-now', auth, async (req, res) => {
  try {
    const viewer = await User.findById(req.user.id).select(VIEWER_FIELDS).lean();
    if (!viewer) return res.status(401).json({ message: 'User not found' });
    const near = hasCoords(viewer) ? { kind: 'miles', miles: FUN_MILES } : viewer.city ? { kind: 'city' } : null;
    if (!viewer.university && !near) {
      return res.status(400).json({
        code: 'NO_PLACE',
        message: 'Add your university or your city on your Profile so we know what’s around you.',
      });
    }

    const hidden = await hiddenUserIds(req.user.id);
    const found = await Post.find({
      author: { $nin: [req.user.id, ...hidden] },
      category: { $in: FUN_CARDS },
      mode: { $ne: 'online' },
      closed: { $ne: true },
      createdAt: { $gt: new Date(Date.now() - FUN_DAYS * DAY_MS) },
    })
      .sort({ createdAt: -1 })
      .limit(300)
      .select('category text mode closed createdAt author')
      .populate('author', AUTHOR_FIELDS)
      .lean();

    const atMyUni = (p) => viewer.university && sameText(viewer.university, p.author.university);
    const posts = found
      .filter((p) => p.author && (atMyUni(p) || (near && withinDistance(viewer, p.author, near))))
      // My university first, then newest
      .sort((a, b) => Number(atMyUni(b)) - Number(atMyUni(a)) || b.createdAt - a.createdAt)
      .slice(0, MAX_RESULTS)
      .map(toPostResult(viewer));

    res.json({ posts, university: viewer.university || '', cards: FUN_CARDS, days: FUN_DAYS, miles: FUN_MILES });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Could not load things to do' });
  }
});

module.exports = router;
