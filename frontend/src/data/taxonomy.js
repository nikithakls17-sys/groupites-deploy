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
  { name: 'Tech', icon: '💻', blurb: 'Code, apps, gadgets and side projects', color: 'bg-primary text-on-primary' },
  { name: 'Arts & Crafts', icon: '🎨', blurb: 'Painting, photography, making things', color: 'bg-accent text-on-accent' },
  { name: 'Music', icon: '🎸', blurb: 'Jam sessions, bands and production', color: 'bg-soft text-on-soft' },
  { name: 'Sports & Fitness', icon: '🏀', blurb: 'Pickup games, workouts and runs', color: 'bg-primary text-on-primary' },
  { name: 'Business & Leadership', icon: '💼', blurb: 'Startups, marketing and clubs', color: 'bg-accent text-on-accent' },
  { name: 'Writing & Communication', icon: '✍️', blurb: 'Stories, blogs and public speaking', color: 'bg-soft text-on-soft' },
  { name: 'Food & Cooking', icon: '🍳', blurb: 'Recipes, baking and food spots', color: 'bg-primary text-on-primary' },
  { name: 'Entertainment', icon: '🎮', blurb: 'Games, movies, anime and fun', color: 'bg-accent text-on-accent' },
  { name: 'Performing Arts', icon: '🎭', blurb: 'Dance, theater and acting', color: 'bg-soft text-on-soft' },
  { name: 'Outdoors', icon: '🏕️', blurb: 'Hiking, camping and gardening', color: 'bg-primary text-on-primary' },
  { name: 'Reading & Learning', icon: '📚', blurb: 'Books, podcasts and languages', color: 'bg-accent text-on-accent' },
  { name: 'Travel & Culture', icon: '✈️', blurb: 'Trips, history and new places', color: 'bg-soft text-on-soft' },
];

export const getFeedCategory = (name) => FEED_CATEGORIES.find((c) => c.name === name);
