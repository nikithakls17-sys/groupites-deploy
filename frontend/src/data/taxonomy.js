// Shared skill/interest taxonomy. Grouping skills and interests into
// broader categories ("branches") lets the Cards page bucket people
// into sections like "Tech" or "Music" instead of one flat list.
export const SKILL_CATEGORIES = {
  Tech: [
    'Frontend',
    'Backend',
    'Mobile Development',
    'Data Science',
    'Machine Learning',
    'Cybersecurity',
    'Game Development',
    'Cloud Computing',
    'DevOps',
    'UI/UX Design',
  ],
  'Arts & Crafts': [
    'Ceramics',
    'Painting',
    'Photography',
    'Sculpting',
    'Knitting',
    'Woodworking',
    'Graphic Design',
  ],
  Music: ['Piano', 'Guitar', 'Singing', 'DJing', 'Music Production', 'Drums', 'Violin'],
  'Sports & Fitness': [
    'Sports',
    'Soccer',
    'Basketball',
    'Yoga',
    'Running',
    'Swimming',
    'Weightlifting',
    'Tennis',
  ],
  'Business & Leadership': [
    'Public Speaking',
    'Marketing',
    'Entrepreneurship',
    'Project Management',
    'Sales',
    'Finance',
  ],
  'Writing & Communication': ['Writing', 'Editing', 'Translation', 'Copywriting', 'Journalism'],
  Culinary: ['Baking', 'Cooking', 'Bartending'],
};

export const INTEREST_CATEGORIES = {
  Entertainment: ['Movies', 'TV Shows', 'Anime', 'Gaming', 'Board Games'],
  'Performing Arts': ['Dance', 'Theater', 'Acting'],
  Outdoors: ['Hiking', 'Camping', 'Gardening', 'Fishing'],
  Food: ['Baking', 'Cooking', 'Trying New Restaurants'],
  'Reading & Learning': ['Reading', 'Podcasts', 'Languages'],
  'Travel & Culture': ['Travel', 'Photography', 'History'],
  'Sports Fandom': ['Watching Sports', 'Esports'],
};

function findCategory(categories, item) {
  const match = Object.entries(categories).find(([, items]) =>
    items.some((i) => i.toLowerCase() === item.toLowerCase())
  );
  return match ? match[0] : 'Other';
}

export const getSkillCategory = (skill) => findCategory(SKILL_CATEGORIES, skill);
export const getInterestCategory = (interest) => findCategory(INTEREST_CATEGORIES, interest);

// Feed categories shown as big cards on the Cards page. Names must match
// CATEGORIES in backend/models/Post.js. Colour classes are written out in
// full so Tailwind picks them up.
export const FEED_CATEGORIES = [
  { name: 'Tech', icon: '💻', blurb: 'Code, apps, gadgets and side projects', color: 'from-indigo-500 to-blue-600' },
  { name: 'Arts & Crafts', icon: '🎨', blurb: 'Painting, photography, making things', color: 'from-pink-500 to-rose-600' },
  { name: 'Music', icon: '🎸', blurb: 'Jam sessions, bands and production', color: 'from-purple-500 to-violet-600' },
  { name: 'Sports & Fitness', icon: '🏀', blurb: 'Pickup games, workouts and runs', color: 'from-green-500 to-emerald-600' },
  { name: 'Business & Leadership', icon: '💼', blurb: 'Startups, marketing and clubs', color: 'from-amber-500 to-orange-600' },
  { name: 'Writing & Communication', icon: '✍️', blurb: 'Stories, blogs and public speaking', color: 'from-sky-500 to-cyan-600' },
  { name: 'Food & Cooking', icon: '🍳', blurb: 'Recipes, baking and food spots', color: 'from-orange-500 to-red-600' },
  { name: 'Entertainment', icon: '🎮', blurb: 'Games, movies, anime and fun', color: 'from-fuchsia-500 to-pink-600' },
  { name: 'Performing Arts', icon: '🎭', blurb: 'Dance, theater and acting', color: 'from-rose-500 to-red-600' },
  { name: 'Outdoors', icon: '🏕️', blurb: 'Hiking, camping and gardening', color: 'from-lime-500 to-green-600' },
  { name: 'Reading & Learning', icon: '📚', blurb: 'Books, podcasts and languages', color: 'from-teal-500 to-cyan-600' },
  { name: 'Travel & Culture', icon: '✈️', blurb: 'Trips, history and new places', color: 'from-cyan-500 to-blue-600' },
];

export const getFeedCategory = (name) => FEED_CATEGORIES.find((c) => c.name === name);
