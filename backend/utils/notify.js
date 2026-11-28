// Creating notifications. Every kind can be switched off in Settings > Notifications
// (User.notificationSettings); a switched-off kind is never stored or sent.
const Notification = require('../models/Notification');
const User = require('../models/User');
const Tag = require('../models/Tag');
const { hiddenUserIds } = require('./blocks');
const { connectionIdsOf } = require('./connections');
const { hasCoords, milesBetween } = require('./distance');

const FITS_PER_DAY = 5; // "fits your skills" notifications per person per 24 hours
const NEAR_MILES = 25; // in-person posts only reach people this close (or in the same city / university)
const DAY_MS = 24 * 60 * 60 * 1000;

const isOn = (user, type) => user?.notificationSettings?.[type] !== false;
const norm = (s) => String(s || '').trim().toLowerCase();
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The server's Socket.io, set at start-up (server.js), for jobs that run without a request
let serverIo = null;
const setIo = (io) => {
  serverIo = io;
};

// Tell the person's open tabs to refresh their badges / list
function ping(io, userId, type) {
  (io || serverIo)?.to(`user:${userId}`).emit('notify', { type });
}

// One notification for one person, if they want this kind. -> the saved notification or null
async function notify(io, { user, type, actor = null, post = null, text = '' }) {
  const who = await User.findById(user).select('notificationSettings').lean();
  if (!who || !isOn(who, type)) return null;
  const saved = await Notification.create({ user, type, actor, post, text });
  ping(io, user, type);
  return saved;
}

// A few words describing a post, e.g. "Pottery workshop Saturday…"
const shortText = (post) => {
  const text = String(post.text || '').trim().replace(/\s+/g, ' ');
  if (!text) return `${post.category} post`;
  return text.length > 48 ? `${text.slice(0, 48).trim()}…` : text;
};

// The skill tags a post is about: every tag on its card, plus any tag named in its text
async function tagsOfPost(post) {
  const tags = await Tag.find().select('label categories').lean();
  const text = norm(post.text);
  return tags
    .filter((t) => (t.categories || []).includes(post.category) || (text && new RegExp(`\\b${escapeRegex(norm(t.label))}\\b`).test(text)))
    .map((t) => t.label);
}

// Is `user` near enough to an in-person post by `author`?
function nearby(user, author) {
  if (hasCoords(user) && hasCoords(author)) return milesBetween(user, author) <= NEAR_MILES;
  if (user.city && norm(user.city) === norm(author.city) && norm(user.state) === norm(author.state)) return true;
  return Boolean(user.university) && norm(user.university) === norm(author.university);
}

// A post just went live (created, or approved after moderation). Tells:
//  - the author's connections: "new post from a connection"
//  - other people whose skill tags overlap it (nearby if it's in person): "fits your skills",
//    at most FITS_PER_DAY a day each
// Never the author, never anyone blocked either way. -> { connections, fits } counts (for tests)
async function notifyNewPost(io, post) {
  const author = await User.findById(post.author).select('name city state university lat lng').lean();
  if (!author) return { connections: 0, fits: 0 };
  const [hidden, connections] = await Promise.all([hiddenUserIds(author._id), connectionIdsOf(author._id)]);
  const blocked = new Set(hidden);
  const snippet = shortText(post);

  let sentToConnections = 0;
  const reached = new Set([String(author._id)]);
  for (const id of connections) {
    if (blocked.has(id)) continue;
    reached.add(id); // connections get this one instead of "fits your skills"
    if (await notify(io, { user: id, type: 'connection_post', actor: author._id, post: post._id, text: snippet })) sentToConnections += 1;
  }

  const labels = await tagsOfPost(post);
  if (!labels.length) return { connections: sentToConnections, fits: 0 };
  const postTags = new Set(labels.map(norm));
  const candidates = await User.find({
    _id: { $nin: [...reached, ...blocked] },
    interests: { $in: labels.map((l) => new RegExp(`^${escapeRegex(l)}$`, 'i')) },
    'notificationSettings.post_fits_skills': { $ne: false },
  })
    .select('interests city state university lat lng')
    .limit(1000)
    .lean();

  let fits = 0;
  const since = new Date(Date.now() - DAY_MS);
  for (const user of candidates) {
    if (post.mode !== 'online' && !nearby(user, author)) continue;
    const shared = [...new Set((user.interests || []).filter((t) => postTags.has(norm(t))))];
    if (!shared.length) continue;
    const today = await Notification.countDocuments({ user: user._id, type: 'post_fits_skills', createdAt: { $gt: since } });
    if (today >= FITS_PER_DAY) continue;
    const text = `"${snippet}" matches ${shared.length} of your skill${shared.length === 1 ? '' : 's'}: ${shared.slice(0, 3).join(', ')}`;
    await Notification.create({ user: user._id, type: 'post_fits_skills', actor: author._id, post: post._id, text });
    ping(io, user._id, 'post_fits_skills');
    fits += 1;
  }
  return { connections: sentToConnections, fits };
}

// Fire and forget (a slow notification must never slow down posting)
function notifyNewPostLater(io, post) {
  notifyNewPost(io, post).catch((err) => console.error('Could not send new-post notifications:', err.message));
}

const EVENTS_PER_DAY = 3; // "campus event fits your skills" per person per 24 hours

// New events on a university's calendar: tell verified students there whose skill tags overlap,
// soonest events first, at most EVENTS_PER_DAY a day each. -> how many were sent (for tests)
async function notifyCampusEvents(domain, events) {
  const tagged = events.filter((e) => e.tags?.length).sort((a, b) => new Date(a.start) - new Date(b.start));
  if (!tagged.length) return 0;
  const allTags = [...new Set(tagged.flatMap((e) => e.tags.map(norm)))];
  const students = await User.find({
    verified: true,
    universityDomain: domain,
    interests: { $in: allTags.map((t) => new RegExp(`^${escapeRegex(t)}$`, 'i')) },
    'notificationSettings.campus_event': { $ne: false },
  })
    .select('interests')
    .limit(5000)
    .lean();
  const since = new Date(Date.now() - DAY_MS);
  let sent = 0;
  for (const student of students) {
    const mine = new Map((student.interests || []).map((t) => [norm(t), t]));
    let today = await Notification.countDocuments({ user: student._id, type: 'campus_event', createdAt: { $gt: since } });
    for (const event of tagged) {
      if (today >= EVENTS_PER_DAY) break;
      const shared = [...new Set(event.tags.filter((t) => mine.has(norm(t))).map((t) => mine.get(norm(t))))];
      if (!shared.length) continue;
      if (await Notification.exists({ user: student._id, type: 'campus_event', event: event._id })) continue;
      await Notification.create({ user: student._id, type: 'campus_event', event: event._id, text: `Fits your skills: ${shared.slice(0, 3).join(', ')}` });
      ping(null, student._id, 'campus_event');
      today += 1;
      sent += 1;
    }
  }
  return sent;
}

module.exports = { notify, ping, notifyNewPost, notifyNewPostLater, notifyCampusEvents, isOn, setIo, FITS_PER_DAY, EVENTS_PER_DAY };
