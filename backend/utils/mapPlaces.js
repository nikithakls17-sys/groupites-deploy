// Where things show on the 3D map, without ever showing where anyone really is.
//  - Posts stand at the post's own spot: chosen when posting ("where I am now", moved 150-300 m)
//    or, by default, a spot 300-1200 m from the author's city centre. Never the author's home.
//  - "I'm free right now" figures stand ~200 m (150-250 m) from where the person said they are.
// The speech bubble: a few words about the post, written by the AI when it's posted (bubbleTopic),
// or the first words of the post when the AI is unavailable.
const ai = require('./ai');
const { hasCoords } = require('./distance');

const METERS_PER_DEG_LAT = 111320;
const TOPIC_MAX = 28;

// A point `meters` away from (lat, lng) in direction `angle` (radians)
function moveBy({ lat, lng }, meters, angle) {
  const dLat = (meters * Math.cos(angle)) / METERS_PER_DEG_LAT;
  const dLng = (meters * Math.sin(angle)) / (METERS_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
  return { lat: lat + dLat, lng: lng + dLng };
}

// Somewhere between min and max meters away, in a random direction (rand: a function giving 0..1)
function offsetPoint(point, min, max, rand = Math.random) {
  return moveBy(point, min + rand() * (max - min), rand() * 2 * Math.PI);
}

// A repeatable "random" from a string (so older posts without a stored spot stay put)
function seeded(str) {
  let h = 2166136261;
  for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

// Default spot for a post: 300-1200 m from the author's city centre (stable per post)
function cityspotFor(postId, author) {
  if (!hasCoords(author)) return null;
  return offsetPoint({ lat: author.lat, lng: author.lng }, 300, 1200, seeded(postId));
}

// The spot to save for a new post. `here` = where the poster is (from the browser), or nothing.
function spotForNewPost(postId, author, here) {
  if (hasCoords(here) && Math.abs(here.lat) <= 90 && Math.abs(here.lng) <= 180) return offsetPoint(here, 150, 300);
  return cityspotFor(postId, author);
}

const spotOf = (post, author) => (hasCoords(post.location) ? post.location : cityspotFor(post._id, author));

// "Free for coffee" figures: ~200 m from where they are
const freeSpot = (here) => offsetPoint(here, 150, 250);

// First few words of the post, e.g. "Pottery workshop"
function topicFromText(post) {
  const words = String(post.text || '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[^\p{L}\p{N}\s'&-]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  let topic = '';
  for (const w of words) {
    if ((topic ? `${topic} ${w}` : w).length > TOPIC_MAX) break;
    topic = topic ? `${topic} ${w}` : w;
  }
  return topic || post.category;
}

const cleanTopic = (t) => {
  const s = String(t || '').replace(/[\r\n"]+/g, ' ').trim();
  return s && s.length <= TOPIC_MAX ? s : null;
};

// Asks the AI for 2-4 words about the post. -> the topic, or null (callers fall back to topicFromText)
async function aiTopic(post) {
  try {
    const { data } = await ai.askJSON(
      `Summarise this activity post in 2 to 4 words for a tiny map speech bubble (no time, no number of people, no emoji, max ${TOPIC_MAX} characters).
Examples: "hackathon team", "pottery", "sunset photo walk", "board game night".
Answer with JSON only: {"bubble":"..."}

Card: ${post.category}
Post: """${String(post.text || '').slice(0, 600)}"""`,
      { expectKey: 'bubble' }
    );
    return cleanTopic(data?.bubble);
  } catch {
    require('./ai').noteFallback('map bubbles');
    return null;
  }
}

module.exports = { moveBy, offsetPoint, seeded, cityspotFor, spotForNewPost, spotOf, freeSpot, topicFromText, aiTopic, cleanTopic, TOPIC_MAX };
