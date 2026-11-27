// Speech bubble text for a post on the map, in the viewer's own time zone:
//   "Need 1 more for hackathon!"   (one spot left)
//   "Pottery Sat 2pm, 2 spots"     (topic, when, spots left)
// post: { topic, eventDate, spotsLeft } from GET /api/map
const DAY_MS = 24 * 60 * 60 * 1000;

const clock = (d) => {
  const h = d.getHours();
  const m = d.getMinutes();
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}`;
};

export function shortWhen(iso, now = new Date()) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = `${clock(d)}${d.getHours() < 12 ? 'am' : 'pm'}`;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const days = Math.floor((d.getTime() - startOfToday) / DAY_MS);
  if (days === 0) return `today ${time}`;
  if (days === 1) return `tmrw ${time}`;
  if (days > 1 && days < 7) return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${time}`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function bubbleText(post, now = new Date()) {
  const topic = post.topic || 'Join me';
  if (post.spotsLeft === 1) return `Need 1 more for ${topic.charAt(0).toLowerCase()}${topic.slice(1)}!`;
  const when = shortWhen(post.eventDate, now);
  const spots = post.spotsLeft > 1 ? `, ${post.spotsLeft} spots` : post.spotsLeft === 0 ? ', full' : '';
  return `${topic}${when ? ` ${when}` : ''}${spots}`;
}

const ACTIVITY_WORDS = { coffee: 'coffee', study: 'studying', sports: 'sports', food: 'food', walk: 'a walk', games: 'games', anything: 'anything' };

// "Free for coffee till 5" / "Free for a walk till 5:30"
export function freeText({ activity, until }) {
  return `Free for ${ACTIVITY_WORDS[activity] || activity} till ${clock(new Date(until))}`;
}
