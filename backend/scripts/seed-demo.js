// Example data that is safe to add to any database (even the shared one): only accounts ending in
// @demo.groupites and their own posts, "free now" statuses and nothing else.
//   npm run seed:demo          add the example accounts (replaces earlier example data)
//   npm run seed:demo:remove   delete every example account and everything they made
// Example accounts show an "Example" tag, can't be messaged, joined or connected with, and can't
// log in (their password is random and never stored anywhere).
require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env'), quiet: true });
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const User = require('../models/User');
const Post = require('../models/Post');
const FreeNow = require('../models/FreeNow');
const Interest = require('../models/Interest');
const Connection = require('../models/Connection');
const Notification = require('../models/Notification');
const Message = require('../models/Message');
const CategoryCount = require('../models/CategoryCount');
const { randomFigure } = require('../utils/figure');
const { storeImages, deleteImages } = require('../utils/cloudinary');
const { spotForNewPost, freeSpot, topicFromText } = require('../utils/mapPlaces');
const { colors } = require('../../shared/figure.json');

const DOMAIN = 'demo.groupites';
const EMAIL = /@demo\.groupites$/i;
const HOUR = 3600e3;
const DAY = 24 * HOUR;

// Places: [lat, lng, city, state, country, hours from UTC]
const PLACES = {
  campus: [38.7593, -93.7389, 'Warrensburg', 'MO', 'United States', -6],
  downtown: [38.7627, -93.7362, 'Warrensburg', 'MO', 'United States', -6],
  pertle: [38.7442, -93.7443, 'Warrensburg', 'MO', 'United States', -6],
  kc: [39.0997, -94.5786, 'Kansas City', 'MO', 'United States', -6],
  lees: [38.9108, -94.3822, "Lee's Summit", 'MO', 'United States', -6],
  sedalia: [38.7045, -93.2283, 'Sedalia', 'MO', 'United States', -6],
  hyderabad: [17.385, 78.4867, 'Hyderabad', 'Telangana', 'India', 5.5],
  chicago: [41.8781, -87.6298, 'Chicago', 'IL', 'United States', -6],
  austin: [30.2672, -97.7431, 'Austin', 'TX', 'United States', -6],
  newyork: [40.7128, -74.006, 'New York', 'NY', 'United States', -5],
  bangalore: [12.9716, 77.5946, 'Bengaluru', 'Karnataka', 'India', 5.5],
};

// [handle, name, home place, bio, skills & interests, university]
const PEOPLE = [
  ['maya', 'Maya Torres', 'campus', 'CS junior. Will trade debugging help for coffee.', ['coding', 'javascript', 'hackathons', 'coffee'], 'University of Central Missouri'],
  ['jordan', 'Jordan Ellis', 'campus', 'Hoops most evenings at the rec center.', ['basketball', 'running', 'fitness'], 'University of Central Missouri'],
  ['priya', 'Priya Raman', 'campus', 'Studying nursing, always up for a study group.', ['studying', 'biology', 'yoga'], 'University of Central Missouri'],
  ['sam', 'Sam Okafor', 'downtown', 'Learning guitar and looking for people to jam with.', ['guitar', 'music', 'songwriting'], 'University of Central Missouri'],
  ['lee', 'Lee Park', 'downtown', 'Pottery wheel beginner, ceramics nerd.', ['pottery', 'painting', 'crafts'], ''],
  ['alex', 'Alex Kim', 'downtown', 'Board games, trivia nights and good coffee.', ['board games', 'trivia', 'coffee'], 'University of Central Missouri'],
  ['riley', 'Riley Brooks', 'pertle', 'Trail runner. Pertle Springs is my happy place.', ['hiking', 'running', 'photography'], 'University of Central Missouri'],
  ['noor', 'Noor Haddad', 'pertle', 'Birdwatching, nature walks and sketching outside.', ['birdwatching', 'drawing', 'hiking'], ''],
  ['casey', 'Casey Morgan', 'campus', 'Theatre kid. Improv on Thursdays.', ['acting', 'improv', 'singing'], 'University of Central Missouri'],
  ['devon', 'Devon Price', 'downtown', 'Home cook who loves feeding a crowd.', ['cooking', 'baking', 'volunteering'], ''],
  ['aisha', 'Aisha Bello', 'kc', 'Product designer in KC. Sketch meetups!', ['design', 'drawing', 'ux'], ''],
  ['marco', 'Marco Silva', 'lees', 'Weekend cyclist and amateur photographer.', ['cycling', 'photography', 'hiking'], ''],
  ['tess', 'Tess Walker', 'sedalia', 'Volunteer at the food pantry, loves gardening.', ['gardening', 'volunteering', 'cooking'], 'State Fair Community College'],
  ['arjun', 'Arjun Reddy', 'hyderabad', 'ML student, cricket on Sundays.', ['machine learning', 'python', 'cricket'], ''],
  ['sneha', 'Sneha Rao', 'hyderabad', 'Classical dancer and part-time tutor.', ['dance', 'teaching', 'reading'], ''],
  ['kiran', 'Kiran Varma', 'hyderabad', 'Startup founder looking for co-builders.', ['startups', 'business', 'coding'], ''],
  ['zoe', 'Zoe Chen', 'chicago', 'Writer and book club host.', ['writing', 'reading', 'poetry'], ''],
  ['diego', 'Diego Morales', 'austin', 'Indie game dev, always up for a game jam.', ['game development', 'gaming', 'pixel art'], ''],
  ['hana', 'Hana Ito', 'newyork', 'Language exchange: Japanese for Spanish?', ['languages', 'travel', 'photography'], ''],
  ['ravi', 'Ravi Shankar', 'bangalore', 'Open source contributor, mentor at weekend hackathons.', ['open source', 'coding', 'mentoring'], ''],
];

// [handle, card, text, in person at (place key, or 'online'), days from now (null = no date), local hour, people needed [min, max], picture in scripts/demo-images]
const POSTS = [
  ['maya', 'Tech', 'Hackathon this weekend: our team needs 1 more person, ideally someone who likes frontend. Pizza on us!', 'campus', 3, 10, [1, 1]],
  ['maya', 'Study Groups', 'Data structures study group before the midterm, bring your questions.', 'campus', 2, 18, [3, 6]],
  ['jordan', 'Sports & Fitness', 'Pickup basketball at the rec center, all levels welcome.', 'campus', 1, 17, [4, 8]],
  ['jordan', 'Sports & Fitness', 'Early morning run around campus, easy pace.', 'campus', 5, 7, [1, 4]],
  ['priya', 'Study Groups', 'Anatomy flashcards session at the library, quiet but friendly.', 'campus', 4, 15, [2, 5]],
  ['priya', 'Sports & Fitness', 'Beginner yoga on the lawn, bring a mat or a towel.', 'campus', 6, 8, [2, 10]],
  ['sam', 'Music', 'Guitar jam downtown: acoustic, easy songs, no pressure.', 'downtown', 2, 19, [2, 5]],
  ['sam', 'Music', 'Looking for a drummer for a small cover band.', 'online', null, null, [1, 1]],
  // Arts & Crafts around UCM, each from a different person, over the next two weeks
  ['lee', 'Arts & Crafts', 'Pottery night at the studio downtown: I have two spare wheel slots. Never thrown a bowl? I’ll show you, clay and aprons included.', 'downtown', 4, 18, [2, 2], 'pottery-wheel.webp'],
  ['noor', 'Arts & Crafts', 'Painting meetup at Pertle Springs: watercolors by the lake. I’ll bring extra brushes and paper, just bring something to sit on.', 'pertle', 6, 16, [2, 8]],
  ['priya', 'Arts & Crafts', 'Crochet circle in the library lounge: total beginners welcome, I have spare hooks and yarn. We’ll start with a simple granny square.', 'campus', 3, 18, [3, 8]],
  ['alex', 'Arts & Crafts', 'Need one more for craft night! Four of us are painting tote bags downtown and the kit came with five. Materials covered.', 'downtown', 5, 19, [1, 1]],
  ['sam', 'Arts & Crafts', 'Skill swap: I’ll teach you guitar basics if you can teach me sketching. An hour each, coffee on me.', 'campus', 8, 17, [1, 1]],
  ['devon', 'Arts & Crafts', 'Candle-making evening: soy wax, jars and scents provided. Make two candles to take home.', 'downtown', 11, 18, [3, 6]],
  ['alex', 'Gaming', 'Board game night: Catan, Codenames and snacks.', 'downtown', 3, 19, [3, 6]],
  ['alex', 'Food & Cooking', 'Coffee and a chat at the café on Pine Street?', 'downtown', 1, 10, [1, 3]],
  ['riley', 'Outdoors', 'Morning hike at Pertle Springs, about 5 miles.', 'pertle', 2, 8, [2, 6]],
  ['riley', 'Outdoors', 'Sunset photo walk along the trails.', 'pertle', 9, 18, [1, 4]],
  ['noor', 'Outdoors', 'Birdwatching by the lake, binoculars to share.', 'pertle', 7, 7, [1, 3]],
  ['casey', 'Performing Arts', 'Improv practice: no experience needed, just come play.', 'campus', 4, 19, [4, 10]],
  ['devon', 'Food & Cooking', 'Potluck dinner: I’ll make the main, bring a side.', 'downtown', 8, 18, [4, 8]],
  ['devon', 'Volunteering', 'Help sort donations at the food pantry.', 'downtown', 10, 9, [3, 8]],
  ['aisha', 'Arts & Crafts', 'Sketch meetup at the Nelson-Atkins, all styles.', 'kc', 6, 13, [2, 8]],
  ['marco', 'Outdoors', 'Weekend bike ride on the Katy Trail.', 'lees', 5, 8, [2, 6]],
  ['tess', 'Volunteering', 'Community garden planting day, gloves provided.', 'sedalia', 7, 9, [3, 10]],
  ['arjun', 'Study Groups', 'Weekly ML paper reading group (online).', 'online', 3, 20, [3, 8]],
  ['arjun', 'Sports & Fitness', 'Sunday cricket at the ground, need two more players.', 'hyderabad', 6, 7, [2, 2]],
  ['sneha', 'Performing Arts', 'Kuchipudi basics for beginners.', 'hyderabad', 4, 18, [3, 8]],
  ['kiran', 'Business & Leadership', 'Looking for a co-founder who loves ed-tech. Coffee?', 'hyderabad', 2, 11, [1, 1]],
  ['zoe', 'Reading & Learning', 'Online book club: this month is a short mystery.', 'online', 9, 19, [3, 12]],
  ['diego', 'Gaming', '48-hour online game jam, need an artist and a sound person.', 'online', 11, 12, [2, 2]],
  ['hana', 'Travel & Culture', 'Japanese–Spanish language exchange at a café.', 'newyork', 3, 17, [1, 4]],
  ['ravi', 'Tech', 'Open source sprint: first-timers welcome, I’ll help you make your first PR.', 'online', 5, 10, [2, 10]],
];

// "I'm free right now": [handle, activity, hours left]
const FREE = [
  ['alex', 'coffee', 2],
  ['jordan', 'sports', 1.5],
  ['priya', 'study', 3],
  ['noor', 'walk', 2],
  ['arjun', 'study', 2],
];

// A time `days` from now at `hour` o'clock in the place's time zone
function localTime(days, hour, utcOffset) {
  const d = new Date(Date.now() + days * DAY);
  d.setUTCHours(0, 0, 0, 0);
  return new Date(d.getTime() + (hour - utcOffset) * HOUR);
}

// Colours spread evenly within each place (so Warrensburg shows every colour), the rest random
function figuresFor(people) {
  const byTown = {};
  return people.map(([, , place]) => {
    const town = PLACES[place][2];
    const n = (byTown[town] = (byTown[town] ?? -1) + 1);
    return { ...randomFigure(), color: colors[n % colors.length].id };
  });
}

async function removeDemo() {
  const ids = (await User.find({ email: EMAIL }).select('_id').lean()).map((u) => u._id);
  if (!ids.length) return { users: 0, posts: 0 };
  const demoPosts = await Post.find({ author: { $in: ids } }).select('_id images').lean();
  const postIds = demoPosts.map((p) => p._id);
  await deleteImages(demoPosts.flatMap((p) => p.images || []).filter((u) => /^https?:/.test(u))).catch(() => {}); // pictures on Cloudinary
  await Promise.all([
    Interest.deleteMany({ $or: [{ user: { $in: ids } }, { post: { $in: postIds } }] }),
    FreeNow.deleteMany({ user: { $in: ids } }),
    Connection.deleteMany({ $or: [{ requester: { $in: ids } }, { recipient: { $in: ids } }] }),
    Notification.deleteMany({ $or: [{ user: { $in: ids } }, { actor: { $in: ids } }, { post: { $in: postIds } }] }),
    Message.deleteMany({ $or: [{ sender: { $in: ids } }, { recipient: { $in: ids } }] }),
    mongoose.connection.db.collection('groupmessages').deleteMany({ $or: [{ sender: { $in: ids } }, { post: { $in: postIds } }] }),
  ]);
  const posts = await Post.deleteMany({ _id: { $in: postIds } });
  const users = await User.deleteMany({ _id: { $in: ids } });
  return { users: users.deletedCount, posts: posts.deletedCount };
}

async function addDemo() {
  const figures = figuresFor(PEOPLE);
  const users = await User.insertMany(
    await Promise.all(
      PEOPLE.map(async ([handle, name, place, bio, interests, university], i) => {
        const [lat, lng, city, state, country] = PLACES[place];
        return {
          email: `${handle}@${DOMAIN}`,
          password: await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10), // nobody can log in
          name,
          bio,
          interests,
          skills: interests.slice(0, 2),
          city,
          state,
          country,
          lat,
          lng,
          university,
          figure: figures[i],
          demo: true,
          verified: false,
          theme: 'latte',
        };
      })
    )
  );
  const byHandle = Object.fromEntries(PEOPLE.map(([handle], i) => [handle, users[i]]));

  // Pictures go where the app keeps post photos: Cloudinary when its keys are set, otherwise the database
  const pictures = {};
  for (const file of new Set(POSTS.map((p) => p[7]).filter(Boolean))) {
    const bytes = require('node:fs').readFileSync(require('node:path').join(__dirname, 'demo-images', file));
    const type = file.endsWith('.webp') ? 'webp' : file.endsWith('.png') ? 'png' : 'jpeg';
    [pictures[file]] = await storeImages([`data:image/${type};base64,${bytes.toString('base64')}`]);
  }

  const posts = POSTS.map(([handle, category, text, where, days, hour, [min, max], picture], i) => {
    const author = byHandle[handle];
    const online = where === 'online';
    const place = PLACES[online ? PEOPLE.find((p) => p[0] === handle)[2] : where];
    const _id = new mongoose.Types.ObjectId();
    const here = online ? null : { lat: place[0], lng: place[1] };
    return {
      _id,
      author: author._id,
      category,
      text,
      mode: online ? 'online' : 'in-person',
      location: online ? undefined : spotForNewPost(_id, author, here),
      eventDate: days == null ? null : localTime(days, hour, place[5]),
      peopleNeededMin: min,
      peopleNeededMax: max,
      bubbleTopic: topicFromText({ text, category }) || '',
      images: picture ? [pictures[picture]] : [],
      status: 'live',
      moderation: { by: 'demo', reason: 'Example data', checkedAt: new Date() },
      createdAt: new Date(Date.now() - (i + 1) * 3 * HOUR),
      updatedAt: new Date(Date.now() - (i + 1) * 3 * HOUR),
    };
  });
  await Post.collection.insertMany(posts);

  await FreeNow.insertMany(
    FREE.map(([handle, activity, hours]) => {
      const u = byHandle[handle];
      const spot = freeSpot({ lat: u.lat, lng: u.lng });
      return { user: u._id, activity, until: new Date(Date.now() + hours * HOUR), lat: spot.lat, lng: spot.lng };
    })
  );
  await CategoryCount.rebuild();
  return { users: users.length, posts: posts.length, free: FREE.length };
}

(async () => {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  await mongoose.connect(process.env.MONGO_URI);
  const where = `${mongoose.connection.host}/${mongoose.connection.name}`; // never the password
  if (process.argv.includes('--remove')) {
    const gone = await removeDemo();
    console.log(`Removed ${gone.users} example accounts and ${gone.posts} example posts from ${where}`);
  } else {
    const gone = await removeDemo();
    const added = await addDemo();
    console.log(`${gone.users ? `Replaced ${gone.users} earlier example accounts. ` : ''}Added ${added.users} example accounts, ${added.posts} posts and ${added.free} "free now" statuses to ${where}`);
  }
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error('Example data failed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});

