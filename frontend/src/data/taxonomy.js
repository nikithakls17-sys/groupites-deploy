// Feed categories. Names, blurbs and groups come from shared/categories.json,
// which the backend reads too, so both sides always agree.
import {
  BookOpen,
  Briefcase,
  ChefHat,
  Clapperboard,
  Drama,
  Dumbbell,
  Gamepad2,
  HandHeart,
  Laptop,
  Library,
  Music,
  Palette,
  PenLine,
  Plane,
  Star,
  Tent,
} from 'lucide-react';
import shared from '../../../shared/categories.json';

const ICONS = {
  Tech: Laptop,
  Gaming: Gamepad2,
  'Arts & Crafts': Palette,
  Music: Music,
  'Performing Arts': Drama,
  'Writing & Communication': PenLine,
  'Sports & Fitness': Dumbbell,
  Outdoors: Tent,
  'Study Groups': BookOpen,
  'Reading & Learning': Library,
  'Business & Leadership': Briefcase,
  'Food & Cooking': ChefHat,
  'Travel & Culture': Plane,
  Volunteering: HandHeart,
  Entertainment: Clapperboard,
};

// [{ name, categories: [{ name, blurb, keywords, icon }] }]; icon is a lucide-react component
export const CATEGORY_GROUPS = shared.groups.map((group) => ({
  ...group,
  categories: group.categories.map((cat) => ({ ...cat, icon: ICONS[cat.name] || Star })),
}));

// Flat list in group order, shown as cards on the Cards page
export const FEED_CATEGORIES = CATEGORY_GROUPS.flatMap((g) => g.categories);

export const getFeedCategory = (name) => FEED_CATEGORIES.find((c) => c.name === name);
