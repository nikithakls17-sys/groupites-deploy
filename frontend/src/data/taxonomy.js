// Feed categories. Names, blurbs and groups come from shared/categories.json,
// which the backend reads too, so both sides always agree.
import shared from '../../../shared/categories.json';

const ICONS = {
  Tech: '💻',
  Gaming: '🕹️',
  'Arts & Crafts': '🎨',
  Music: '🎸',
  'Performing Arts': '🎭',
  'Writing & Communication': '✍️',
  'Sports & Fitness': '🏀',
  Outdoors: '🏕️',
  'Study Groups': '📝',
  'Reading & Learning': '📚',
  'Business & Leadership': '💼',
  'Food & Cooking': '🍳',
  'Travel & Culture': '✈️',
  Volunteering: '🤝',
  Entertainment: '🎮',
};

// Card colours rotate through the palette. Written out in full so Tailwind picks them up.
const COLORS = ['bg-primary text-on-primary', 'bg-accent text-on-accent', 'bg-soft text-on-soft'];

// [{ name, categories: [{ name, blurb, keywords, icon }] }] for the Interests page
export const CATEGORY_GROUPS = shared.groups.map((group) => ({
  ...group,
  categories: group.categories.map((cat) => ({ ...cat, icon: ICONS[cat.name] || '⭐' })),
}));

// Flat list in group order, shown as big cards on the Cards page
export const FEED_CATEGORIES = CATEGORY_GROUPS.flatMap((g) => g.categories).map((cat, i) => ({
  ...cat,
  color: COLORS[i % COLORS.length],
}));

export const getFeedCategory = (name) => FEED_CATEGORIES.find((c) => c.name === name);
