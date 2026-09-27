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
