// Fills the database with demo data: 15 accounts, posts, interested people, connections and requests,
// direct messages (some unread), and group chats. Safe to run again: it first removes the old
// @seed.test accounts together with everything that belonged to them. Real accounts are never touched.
//   npm run seed
// Demo login: user13@seed.test / Password123 (Taylor Nguyen). The test scripts use user1..user11.
// Taylor is the only verified student (the only seeded account that can create posts).
require('dotenv').config();
const VERIFIED_SEED_USER = 13;
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const User = require('../models/User');
const Post = require('../models/Post');
const Connection = require('../models/Connection');
const Notification = require('../models/Notification');
const Message = require('../models/Message');
const Interest = require('../models/Interest');
const GroupMessage = require('../models/GroupMessage');
const Seen = require('../models/Seen');
const FreeNow = require('../models/FreeNow');
const Comment = require('../models/Comment');
const Reaction = require('../models/Reaction');
const CategoryCount = require('../models/CategoryCount');

const ago = (hours) => new Date(Date.now() - hours * 60 * 60 * 1000);

// City coordinates, for the "within N miles" filters
const COORDS = {
  Warrensburg: { lat: 38.7628, lng: -93.736 },
  'Knob Noster': { lat: 38.7667, lng: -93.5586 }, // ~10 mi from Warrensburg
  Sedalia: { lat: 38.7045, lng: -93.2283 }, // ~28 mi
  'Kansas City': { lat: 39.0997, lng: -94.5786 }, // ~50 mi
  Toronto: { lat: 43.6532, lng: -79.3832 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  'Los Angeles': { lat: 34.0522, lng: -118.2437 },
  London: { lat: 51.5072, lng: -0.1276 },
  'New York City': { lat: 40.7128, lng: -74.006 },
  Sydney: { lat: -33.8688, lng: 151.2093 },
  Rome: { lat: 41.9028, lng: 12.4964 },
};

const UCM = 'University of Central Missouri';
const ALL_CARDS = ['Tech', 'Arts & Crafts', 'Music', 'Food & Cooking', 'Entertainment', 'Outdoors'];

// user1 .. user15, in this order (the first 12 are what the test scripts use; keep their order).
// "at" nudges a pin a little so people in the same city don't sit on top of each other on the map.
// Stick figures for user1 .. user15 (same order as `people`): together they show every colour,
// body, hair, gesture, hat and accessory, and several accessibility aids, so the map looks varied.
const f = (color, body, hair, eyes, arms, hat, accessory, accColor, aid = 'none') => ({ color, body, hair, eyes, arms, hat, accessory, accColor, aid });
const FIGURES = [
  f('coral', 'short', 'curly', 'happy', 'wave', 'none', 'headphones', 'blue'),
  f('tangerine', 'tall', 'long', 'dots', 'point', 'none', 'glasses', 'sky'),
  f('pink', 'round', 'buns', 'happy', 'cheer', 'none', 'scarf', 'teal', 'wheelchair'),
  f('green', 'tall', 'short', 'sleepy', 'hips', 'cap', 'backpack', 'coral'),
  f('teal', 'short', 'none', 'dots', 'many', 'beanie', 'none', 'pink'),
  f('sky', 'round', 'curly', 'happy', 'relaxed', 'none', 'sunglasses', 'tangerine', 'cane'),
  f('blue', 'tall', 'long', 'happy', 'wave', 'tophat', 'scarf', 'pink', 'hearing'),
  f('ink', 'short', 'short', 'dots', 'cheer', 'none', 'headphones', 'green'),
  f('coral', 'round', 'long', 'sleepy', 'point', 'cap', 'none', 'ink', 'prosthetic'),
  f('tangerine', 'short', 'buns', 'happy', 'relaxed', 'none', 'glasses', 'blue', 'whitecane'),
  f('pink', 'tall', 'curly', 'dots', 'hips', 'beanie', 'backpack', 'sky'),
  f('green', 'short', 'long', 'happy', 'wave', 'none', 'scarf', 'coral', 'crutches'),
  f('teal', 'tall', 'buns', 'happy', 'cheer', 'none', 'backpack', 'tangerine'), // Taylor, the demo login
  f('sky', 'short', 'short', 'dots', 'many', 'cap', 'sunglasses', 'green'),
  f('blue', 'round', 'curly', 'happy', 'point', 'none', 'glasses', 'coral', 'wheelchair'),
];

// Body colours, user1 .. user15: every colour used about equally, and no two people in the same
// place share one (Warrensburg: red, green, teal, purple; Knob Noster: orange, blue; ...)
const SEED_COLORS = ['coral', 'green', 'ink', 'coral', 'tangerine', 'pink', 'green', 'teal', 'sky', 'blue', 'tangerine', 'pink', 'teal', 'sky', 'blue'];
const COLOR_IDS = ['coral', 'tangerine', 'pink', 'green', 'teal', 'sky', 'blue', 'ink'];
// Hat / accessory colour: as picked, unless it's the same as the body colour
const seedFigure = (i) => {
  const color = SEED_COLORS[i];
  const accColor = FIGURES[i].accColor === color ? COLOR_IDS[(COLOR_IDS.indexOf(color) + 3) % COLOR_IDS.length] : FIGURES[i].accColor;
  return { ...FIGURES[i], color, accColor };
};

const people = [
  { name: 'Jamie Rivera',  city: 'Warrensburg', state: 'Missouri',   country: 'United States', skills: ['Frontend', 'Piano'],               interests: ['Movies', 'Gaming'],     bio: 'CS junior who loves building small web apps and playing piano.', university: UCM },
  { name: 'Priya Nair',    city: 'Warrensburg', state: 'Missouri',   country: 'United States', skills: ['UI/UX Design', 'Photography'],     interests: ['Travel'],               bio: 'Designer and photographer. Always looking for a good photo walk.', university: UCM },
  { name: 'Morgan Lee',    city: 'Kansas City', state: 'Missouri',   country: 'United States', skills: ['Data Science', 'Machine Learning'], interests: ['Reading', 'Podcasts'],  bio: 'Data science student exploring machine learning. Study groups welcome.', university: 'University of Missouri-Kansas City' },
  { name: 'Alex Chen',     city: 'Toronto',     state: 'Ontario',    country: 'Canada',        skills: ['Backend', 'Ceramics'],             interests: ['Baking'],               bio: 'Backend developer by day, ceramics by weekend.', university: 'University of Toronto' },
  { name: 'Sam Patel',     city: 'Mumbai',      state: 'Maharashtra', country: 'India',        skills: ['Sports', 'Frontend'],              interests: ['Dance'],                bio: 'Sports fan who also writes frontend code.', university: 'University of Mumbai' },
  { name: 'Diego Alvarez', city: 'Los Angeles', state: 'California', country: 'United States', skills: ['Game Development', 'Guitar'],      interests: ['Anime', 'Gaming'],      bio: 'Game developer and guitarist.', university: 'UCLA' },
  { name: 'Emma Wilson',   city: 'London',      state: 'Greater London', country: 'United Kingdom', skills: ['Marketing', 'Public Speaking'], interests: ['Theater'],          bio: 'Marketing student who loves the theatre.', university: 'University College London' },
  { name: 'Noah Kim',      city: 'New York City', state: 'New York', country: 'United States', skills: ['Cybersecurity', 'DevOps'],         interests: ['Board Games'],          bio: 'Security nerd and board game collector.', university: 'New York University' },
  { name: 'Olivia Brown',  city: 'Sydney',      state: 'New South Wales', country: 'Australia', skills: ['Baking', 'Cooking'],              interests: ['Hiking'],               bio: 'Baker, hiker, occasional cook.', university: 'University of Sydney' },
  { name: 'Sofia Rossi',   city: 'Rome',        state: 'Lazio',      country: 'Italy',         skills: ['Painting', 'Sculpting'],           interests: ['Photography'],          bio: 'Painter and sculptor from Rome.', university: 'Sapienza University of Rome' },
  { name: 'Riley Brooks',  city: 'Knob Noster', state: 'Missouri',   country: 'United States', skills: ['Woodworking', 'Drums'],            interests: ['Camping'],              bio: 'Woodworker and drummer, always up for camping.', university: UCM },
  { name: 'Casey Morgan',  city: 'Sedalia',     state: 'Missouri',   country: 'United States', skills: ['Cooking', 'Writing'],              interests: ['Gardening'],            bio: 'Writer, cook and gardener from Sedalia.', university: '' },
  // user13: the demo login
  { name: 'Taylor Nguyen', city: 'Warrensburg', state: 'Missouri',   country: 'United States', skills: ['Frontend', 'Writing'],             interests: ['Hiking', 'Board Games'], categories: ALL_CARDS, university: UCM, at: { lat: 38.7701, lng: -93.7344 }, bio: 'CS student at UCM. Always up for a hackathon, a hike, or a board game night.' },
  { name: 'Jordan Ellis',  city: 'Warrensburg', state: 'Missouri',   country: 'United States', skills: ['Guitar', 'Cooking'],               interests: ['Movies', 'Camping'],    categories: ALL_CARDS, university: UCM, at: { lat: 38.7553, lng: -93.7451 }, bio: 'Plays guitar, cooks too much food, and loves organizing group hangouts.' },
  { name: 'Avery Santos',  city: 'Knob Noster', state: 'Missouri',   country: 'United States', skills: ['Photography', 'Painting'],         interests: ['Travel', 'Theater'],    categories: ALL_CARDS, university: UCM, at: { lat: 38.7712, lng: -93.553 },  bio: 'Photographer and weekend painter. Happy to teach, happy to learn.' },
];
// Indexes into `people` (user number minus 1) used below
const ALEX = 3, RILEY = 10, CASEY = 11, TAYLOR = 12, JORDAN = 13, AVERY = 14;

// Posts: who wrote it, category, text, hours ago, and optionally mode, min/max people needed, closed, key
const posts = [
  // The original ten (unchanged text)
  { by: 0,  category: 'Tech',           text: 'Working on a React app to find study partners on campus. Anyone want to pair on it?', hours: 110 },
  { by: 10, category: 'Tech',           text: 'Building a small robot arm with an Arduino this weekend.', hours: 100 },
  { by: 2,  category: 'Tech',           text: 'Starting a machine learning study group in Kansas City, DM me!', hours: 90 },
  { by: 1,  category: 'Arts & Crafts',  text: 'Photo walk downtown Saturday morning, bring any camera.', hours: 80 },
  { by: 9,  category: 'Arts & Crafts',  text: 'Finished a new oil painting, working on the next one now.', hours: 75 },
  { by: 10, category: 'Arts & Crafts',  text: 'Making a walnut coffee table, almost done sanding.', hours: 65 },
  { by: 5,  category: 'Music',          text: 'Looking for a drummer to jam with on weekends.', hours: 55 },
  { by: 11, category: 'Food & Cooking', text: 'Trying a new sourdough recipe, will share results.', hours: 45 },
  { by: 5,  category: 'Entertainment',  text: 'Anyone up for a game night? Board games or Smash.', hours: 36 },
  { by: 11, category: 'Outdoors',       text: 'Spring garden is planted, tomatoes and peppers this year.', hours: 28 },
  // Demo posts around Warrensburg
  { key: 'hack',    by: TAYLOR, category: 'Tech',           text: 'Hackathon next month and my team needs two more. Frontend or backend, all skill levels welcome.', hours: 30, min: 2, max: 3 },
  { key: 'hike',    by: TAYLOR, category: 'Outdoors',       text: 'Sunday morning hike at Knob Noster State Park. Easy trail, bring water. Meeting at 8 am.', hours: 20, min: 3, max: 6 },
  { key: 'board',   by: TAYLOR, category: 'Entertainment',  text: 'Board game night at my place on Friday. I have Catan and Codenames.', hours: 8, min: 3, max: 5 },
  { key: 'study',   by: TAYLOR, category: 'Tech',           text: 'Online study session for the data structures exam. Voice call, Sunday evening.', hours: 50, mode: 'online', min: 2, max: 8 },
  { key: 'jam',     by: JORDAN, category: 'Music',          text: 'Open jam in the practice room on Thursday. Guitars, drums, anything goes.', hours: 40, min: 2, max: 5 },
  { key: 'potluck', by: JORDAN, category: 'Food & Cooking', text: 'Potluck dinner is done, thanks everyone who came! Leftovers were gone in ten minutes.', hours: 96, closed: true },
  { key: 'pasta',   by: JORDAN, category: 'Food & Cooking', text: 'Cooking class: homemade pasta from scratch. I bring the flour, you bring the appetite.', hours: 12, min: 2, max: 4 },
  { key: 'trivia',  by: AVERY,  category: 'Entertainment',  text: 'Trivia night at the student union on Wednesday. Teams of four, we need one more!', hours: 26, min: 1, max: 1 },
  { key: 'photo',   by: AVERY,  category: 'Arts & Crafts',  text: 'Sunset photo walk at Pertle Springs. Bring any camera, a phone works too.', hours: 16, min: 2, max: 6 },
  { key: 'paint',   by: AVERY,  category: 'Arts & Crafts',  text: 'Painting afternoon with snacks. All supplies provided, beginners welcome.', hours: 70, min: 2, max: 4 },
  { key: 'pair',    by: ALEX,   category: 'Tech',           text: 'Remote pair-programming sessions on a Node.js side project. Evenings, Toronto time.', hours: 60, mode: 'online', min: 1, max: 2 },
  { key: 'dance',   by: 4,      category: 'Entertainment',  text: 'Starting a casual Bollywood dance group, no experience needed.', hours: 35, min: 3, max: 10 },
];

// [post key, who pressed Interested, hours ago]
const interests = [
  ['hack', JORDAN, 26], ['hack', AVERY, 24],
  ['hike', ALEX, 18], ['hike', CASEY, 14],
  ['board', AVERY, 6],
  ['study', CASEY, 40],
  ['jam', TAYLOR, 30], ['jam', RILEY, 28],
  ['potluck', TAYLOR, 90], ['potluck', AVERY, 88],
  ['trivia', TAYLOR, 20], ['trivia', JORDAN, 18],
  ['photo', TAYLOR, 14],
];

// Connections: [who asked, who was asked, hours ago, accepted]. Not accepted = a waiting request.
// The test scripts message user1-2, 1-3, 2-3, 8-9 and 10-11, and only connections can message.
const connections = [
  [TAYLOR, JORDAN, 60, true],
  [AVERY, TAYLOR, 29, true],
  [ALEX, TAYLOR, 22, false],  // Taylor's requests to answer
  [CASEY, TAYLOR, 10, false],
  [JORDAN, AVERY, 15, false], // Avery's request to answer
  [CASEY, ALEX, 40, true],
  [0, 1, 200, true], [0, 2, 200, true], [1, 2, 200, true], [7, 8, 200, true], [9, 10, 200, true],
];

// Direct messages: [from, to, text, hours ago, unread]
const dms = [
  [JORDAN, TAYLOR, "Hey! Saw your hackathon post, I'm in if you still need people.", 26],
  [TAYLOR, JORDAN, 'Yes! It is next month at the library. Do you do frontend or backend?', 25.5],
  [JORDAN, TAYLOR, 'Mostly backend, but I can help with React too.', 25],
  [TAYLOR, JORDAN, "Perfect, that fills the team. I'll make a group chat so everyone can plan.", 24.5],
  [JORDAN, TAYLOR, 'Sounds good. Also, are you coming to the jam on Thursday?', 3, true],
  [JORDAN, TAYLOR, 'Bring your guitar, we are short on string players.', 2.9, true],
  [AVERY, TAYLOR, 'Hi Taylor! Thanks for connecting.', 27],
  [TAYLOR, AVERY, 'Of course! Love your photos. Are you coming to the sunset walk?', 26.5],
  [AVERY, TAYLOR, "Wouldn't miss it. I'll bring my 50mm lens.", 26],
  [TAYLOR, AVERY, 'See you there!', 25.8],
  [CASEY, ALEX, 'Hi from Sedalia!', 38],
  [ALEX, CASEY, 'Hello from Toronto, small world.', 37.5],
  [CASEY, ALEX, 'Do you cook? I am always collecting recipes.', 37],
];

// Group chats: [post key, who wrote it, text, hours ago]
const groupChats = [
  ['hack', TAYLOR, 'Welcome to the hackathon team chat!', 23],
  ['hack', JORDAN, 'Thanks! Should we pick a project idea first?', 22.5],
  ['hack', AVERY, "I can do the design, I'll sketch some screens tonight.", 22],
  ['hack', TAYLOR, "Great. Let's meet Tuesday at the library, 6 pm.", 21],
  ['hack', JORDAN, 'Works for me.', 20.5],
  ['jam', JORDAN, 'Practice room 2 is booked for Thursday at 7 pm.', 27],
  ['jam', TAYLOR, "I'll bring my acoustic.", 26],
  ['jam', RILEY, "I'll bring the drums.", 25],
  ['potluck', JORDAN, 'Dinner is at 6, thanks for coming everyone!', 92],
  ['potluck', AVERY, 'The pasta salad was amazing.', 91],
  ['potluck', TAYLOR, 'Same time next month?', 90],
  ['potluck', JORDAN, 'Definitely. Closing this post now.', 89],
  ['trivia', AVERY, 'We need one more for the quiz team!', 19],
  ['trivia', TAYLOR, "I'm in.", 18],
  ['trivia', JORDAN, 'Me too, I will bring snacks.', 17],
];

// Removes the old seed accounts and everything that pointed at them (so re-running leaves no leftovers)
async function wipeSeedData() {
  const oldUsers = await User.find({ email: /@seed\.test$/ }).select('_id').lean();
  const userIds = oldUsers.map((u) => u._id);
  const oldPosts = await Post.find({ author: { $in: userIds } }).select('_id').lean();
  const postIds = oldPosts.map((p) => p._id);
  await Promise.all([
    Connection.deleteMany({ $or: [{ requester: { $in: userIds } }, { recipient: { $in: userIds } }] }),
    Notification.deleteMany({ $or: [{ user: { $in: userIds } }, { actor: { $in: userIds } }] }),
    Message.deleteMany({ $or: [{ sender: { $in: userIds } }, { recipient: { $in: userIds } }] }),
    Seen.deleteMany({ user: { $in: userIds } }),
    FreeNow.deleteMany({ user: { $in: userIds } }),
    Interest.deleteMany({ $or: [{ user: { $in: userIds } }, { post: { $in: postIds } }] }),
    GroupMessage.deleteMany({ $or: [{ sender: { $in: userIds } }, { post: { $in: postIds } }] }),
    Comment.deleteMany({ post: { $in: postIds } }),
    Reaction.deleteMany({ post: { $in: postIds } }),
    Post.deleteMany({ _id: { $in: postIds } }),
  ]);
  await User.deleteMany({ _id: { $in: userIds } });
}

const stamps = (hours) => ({ createdAt: ago(hours), updatedAt: ago(hours) });
const KEEP_DATES = { timestamps: false }; // so the dates above are kept as written

(async () => {
  const started = Date.now();
  try {
    await mongoose.connect(process.env.MONGO_URI);
    await wipeSeedData();

    // Accounts
    const password = await bcrypt.hash('Password123', 10);
    const users = await User.insertMany(
      people.map((p, i) => {
        const { at, ...fields } = p;
        // Only the demo login (user13, Taylor) is a verified student, so the demo can show posting.
        // Everyone else is not verified: they can browse but not create posts.
        const verified = i === VERIFIED_SEED_USER - 1
          ? { verified: true, verifiedAt: new Date(), university: UCM, universityDomain: 'ucmo.edu' }
          : { verified: false };
        return { ...fields, ...COORDS[p.city], ...at, email: `user${i + 1}@seed.test`, password, ...verified, figure: seedFigure(i) };
      })
    );
    const id = (i) => users[i]._id;

    // Posts
    const created = await Post.insertMany(
      posts.map((p) => ({
        author: id(p.by),
        category: p.category,
        text: p.text,
        mode: p.mode || 'in-person',
        peopleNeededMin: p.min ?? null,
        peopleNeededMax: p.max ?? null,
        closed: Boolean(p.closed),
        ...stamps(p.hours),
      })),
      KEEP_DATES
    );
    const postId = Object.fromEntries(posts.map((p, i) => [p.key, created[i]._id]).filter(([key]) => key));

    // Interested, connections, messages (oldest first, so ids follow the time order), group chats
    await Interest.insertMany(
      interests.map(([key, who, h]) => ({ post: postId[key], user: id(who), ...stamps(h) })),
      KEEP_DATES
    );
    await Connection.insertMany(
      connections.map(([from, to, h, accepted]) => ({
        requester: id(from),
        recipient: id(to),
        pair: Connection.pairKey(id(from), id(to)),
        status: accepted ? 'accepted' : 'pending',
        acceptedAt: accepted ? ago(h - 1) : null,
        ...stamps(h),
      })),
      KEEP_DATES
    );
    // Taylor's notifications for those requests and acceptances, so the panel isn't empty
    await Notification.insertMany(
      [
        { user: id(TAYLOR), type: 'connection_request', actor: id(ALEX), ...stamps(22) },
        { user: id(TAYLOR), type: 'connection_request', actor: id(CASEY), ...stamps(10) },
        { user: id(TAYLOR), type: 'connection_accepted', actor: id(JORDAN), read: true, ...stamps(59) },
      ],
      KEEP_DATES
    );
    await Message.insertMany(
      [...dms]
        .sort((a, b) => b[3] - a[3])
        .map(([from, to, text, h, unread]) => ({
          sender: id(from),
          recipient: id(to),
          text,
          readAt: unread ? null : ago(h), // null = not read yet
          ...stamps(h),
        })),
      KEEP_DATES
    );
    await GroupMessage.insertMany(
      [...groupChats]
        .sort((a, b) => b[3] - a[3])
        .map(([key, who, text, h]) => ({ post: postId[key], sender: id(who), text, ...stamps(h) })),
      KEEP_DATES
    );

    // The demo login last looked at who is interested in its posts 3 days ago, so the
    // Notifications panel and the side-menu badges show new things right away
    await Seen.insertMany([{ user: id(TAYLOR), matchesSeenAt: ago(72), interestedSeenAt: ago(72) }]);

    // Two people near campus are "free right now" on the map (spots already ~200 m off)
    await FreeNow.insertMany([
      { user: id(AVERY), activity: 'coffee', until: new Date(Date.now() + 3 * 3600e3), lat: 38.7655, lng: -93.7392 },
      { user: id(RILEY), activity: 'sports', until: new Date(Date.now() + 2 * 3600e3), lat: 38.7584, lng: -93.7318 },
    ]);

    // The Cards page counts per category
    await CategoryCount.rebuild();

    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(
      `Seeded ${users.length} users, ${created.length} posts, ${interests.length} interested, ` +
        `${connections.length} connections, ${dms.length} messages and ${groupChats.length} group messages in ${seconds}s`
    );
    console.log('Demo login: user13@seed.test / Password123 (Taylor Nguyen, verified student - can post)');
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();

