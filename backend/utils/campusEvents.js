// University event calendars: importing upcoming campus events (once a day, and when an admin
// presses Refresh), tagging them with our cards and skill tags, and who gets to see them.
const crypto = require('node:crypto');
const University = require('../models/University');
const CampusEvent = require('../models/CampusEvent');
const Tag = require('../models/Tag');
const ai = require('./ai');
const { fetchFeed, parseFeed } = require('./calendarFeeds');
const { offsetPoint, seeded } = require('./mapPlaces');
const { groups } = require('../../shared/categories.json');

const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 30; // import the next 30 days
const AI_BATCH = 15; // events per AI request
const AI_MAX_PER_RUN = 150; // more than this in one import: the rest get keyword tags
const CARDS = groups.flatMap((g) => g.categories.map((c) => ({ name: c.name, keywords: c.keywords || [] })));
const CARD_NAMES = CARDS.map((c) => c.name);

// Universities set up out of the box. UCM's public calendar (25Live / Trumba) publishes an iCal feed.
const DEFAULT_UNIVERSITIES = [
  {
    domain: 'ucmo.edu',
    name: 'University of Central Missouri',
    short: 'UCM',
    lat: 38.7583,
    lng: -93.7396,
    timezone: 'America/Chicago',
    calendarFeeds: [{ url: 'https://25livepub.collegenet.com/calendars/ucmo-calendar.ics', type: 'ical', addedBy: 'setup' }],
  },
];

// Adds the default universities the first time (never changes ones that exist, so admins' edits stay)
async function ensureDefaultUniversities() {
  for (const u of DEFAULT_UNIVERSITIES) {
    await University.updateOne({ domain: u.domain }, { $setOnInsert: u }, { upsert: true });
    // Older copies made before time zones existed get theirs (nothing else is changed)
    if (u.timezone) await University.updateOne({ domain: u.domain, timezone: { $in: [null, ''] } }, { $set: { timezone: u.timezone } });
  }
}

const norm = (s) => String(s || '').trim().toLowerCase();
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const mentions = (text, word) => new RegExp(`\\b${escapeRegex(norm(word))}\\b`, 'i').test(text);
const fingerprintOf = (e) =>
  crypto
    .createHash('sha1')
    .update([e.title, e.start?.toISOString(), e.end?.toISOString() || '', e.location, e.description, e.link].join('|'))
    .digest('hex');

const tagKeyOf = (e) => crypto.createHash('sha1').update([e.title, e.description].join('|')).digest('hex');

// --- Tagging ---
// Keyword matching: a card fits when its name or one of its keywords is in the title or description;
// a skill tag fits when its label is.
function keywordTags(event, tagLabels) {
  const text = `${event.title}\n${event.description}`;
  return {
    cards: CARDS.filter((c) => [c.name, ...c.keywords].some((k) => mentions(text, k))).map((c) => c.name),
    tags: tagLabels.filter((t) => t.length > 2 && mentions(text, t)).slice(0, 8),
    source: 'keywords',
  };
}

const aiPrompt = (events, tagLabels) => `You tag university campus events with a fixed list of activity cards and skill tags.
Cards (use ONLY these exact names): ${CARD_NAMES.join(', ')}
Skill tags (use ONLY these exact labels): ${tagLabels.join(', ')}
For each event give 0-2 cards and 0-5 skill tags that really fit. Academic deadlines and office closures get none.
Answer with JSON only: {"events":[{"i":0,"cards":["..."],"tags":["..."]}]}

Events:
${events.map((e, i) => `${i}. ${e.title} — ${String(e.description || '').replace(/\s+/g, ' ').slice(0, 220)}`).join('\n')}`;

// The AI tags a batch; anything not on our lists is dropped. If the AI fails, keyword matching.
async function tagBatch(events, tagLabels) {
  const byLabel = new Map(tagLabels.map((t) => [norm(t), t]));
  const byCard = new Map(CARD_NAMES.map((c) => [norm(c), c]));
  try {
    const { data } = await ai.askJSON(aiPrompt(events, tagLabels), { expectKey: 'events', timeoutMs: 20000 });
    if (!Array.isArray(data?.events)) throw new Error('No events in the AI answer');
    const answers = new Map(data.events.map((a) => [Number(a.i), a]));
    return events.map((e, i) => {
      const a = answers.get(i);
      if (!a) return keywordTags(e, tagLabels);
      const cards = [...new Set((Array.isArray(a.cards) ? a.cards : []).map((c) => byCard.get(norm(c))).filter(Boolean))].slice(0, 2);
      const tags = [...new Set((Array.isArray(a.tags) ? a.tags : []).map((t) => byLabel.get(norm(t))).filter(Boolean))].slice(0, 5);
      return { cards, tags, source: 'ai' };
    });
  } catch {
    ai.noteFallback('campus events');
    return events.map((e) => keywordTags(e, tagLabels));
  }
}

async function tagEvents(events) {
  if (!events.length) return [];
  const tagLabels = (await Tag.find().select('label').lean()).map((t) => t.label).filter(Boolean);
  const out = [];
  for (let i = 0; i < events.length; i += AI_BATCH) {
    const batch = events.slice(i, i + AI_BATCH);
    out.push(...(i < AI_MAX_PER_RUN && ai.isConfigured() ? await tagBatch(batch, tagLabels) : batch.map((e) => keywordTags(e, tagLabels))));
  }
  return out;
}

// --- Importing ---
// One feed of one university. Keeps events in the next WINDOW_DAYS, adds new ones, updates changed
// ones (and re-tags only those), removes ones the calendar dropped and ones that are over.
// -> { upcoming, added, updated, removed }
async function importFeed(university, feed, { now = new Date(), fetchText = fetchFeed, tagger = tagEvents } = {}) {
  const until = new Date(now.getTime() + WINDOW_DAYS * DAY_MS);
  const events = parseFeed(await fetchText(feed.url), feed.type).filter((e) => e.start < until && (e.end || e.start) >= now);
  const unique = [...new Map(events.map((e) => [e.uid, e])).values()];

  const saved = new Map(
    (await CampusEvent.find({ domain: university.domain, uid: { $in: unique.map((e) => e.uid) } }).select('uid fingerprint tagKey cards tags tagSource').lean()).map((e) => [e.uid, e])
  );
  const existing = new Map([...saved].map(([uid, e]) => [uid, e.fingerprint]));
  const withPrint = unique.map((e) => ({ ...e, fingerprint: fingerprintOf(e), tagKey: tagKeyOf(e) }));
  const changed = withPrint.filter((e) => existing.get(e.uid) !== e.fingerprint);
  // AI-tag each event once: a new time, room or link keeps the AI's tags; only a new title or
  // description is tagged again (keyword-tagged ones get another go at the AI)
  const keep = (e) => {
    const old = saved.get(e.uid);
    return old && old.tagKey === e.tagKey && old.tagSource === 'ai' ? { cards: old.cards, tags: old.tags, source: 'ai' } : null;
  };
  const toTag = changed.filter((e) => !keep(e));
  const fresh = await tagger(toTag);
  const freshByUid = new Map(toTag.map((e, i) => [e.uid, fresh[i]]));
  const tags = changed.map((e) => keep(e) || freshByUid.get(e.uid));

  if (changed.length) {
    await CampusEvent.bulkWrite(
      changed.map((e, i) => ({
        updateOne: {
          filter: { domain: university.domain, uid: e.uid },
          update: {
            $set: {
              feedUrl: feed.url,
              title: e.title.slice(0, 300),
              description: e.description || '',
              start: e.start,
              end: e.end,
              allDay: Boolean(e.allDay),
              location: e.location || '',
              link: /^https?:\/\//i.test(e.link) ? e.link.slice(0, 600) : '',
              cards: tags[i]?.cards || [],
              tags: tags[i]?.tags || [],
              tagSource: tags[i]?.source || '',
              fingerprint: e.fingerprint,
              tagKey: e.tagKey,
            },
          },
          upsert: true,
        },
      }))
    );
  }

  // Dropped from the calendar (cancelled or moved out of the window), and anything already over
  const dropped = await CampusEvent.deleteMany({ domain: university.domain, feedUrl: feed.url, uid: { $nin: unique.map((e) => e.uid) } });
  const over = await CampusEvent.deleteMany({
    domain: university.domain,
    $or: [{ end: { $lt: now } }, { end: null, start: { $lt: new Date(now.getTime() - 3 * 60 * 60 * 1000) } }],
  });
  const added = changed.filter((e) => !existing.has(e.uid)).length;
  if (added) {
    // New events that fit students' skills -> a notification (utils/notify.js; required here to avoid a loop)
    const fresh = await CampusEvent.find({ domain: university.domain, uid: { $in: changed.filter((e) => !existing.has(e.uid)).map((e) => e.uid) } }).lean();
    await require('./notify')
      .notifyCampusEvents(university.domain, fresh)
      .catch((err) => console.error('Could not send campus event notifications:', err.message));
  }
  return { upcoming: unique.length, added, updated: changed.length - added, removed: dropped.deletedCount + over.deletedCount };
}

// Every feed of every university (or one university). Each feed's result is saved on it.
// -> [{ domain, url, ok, upcoming?, added?, updated?, removed?, error? }]
async function importAll({ domain, now, fetchText, tagger } = {}) {
  const universities = await University.find(domain ? { domain } : { 'calendarFeeds.0': { $exists: true } });
  const results = [];
  for (const uni of universities) {
    for (const feed of uni.calendarFeeds) {
      try {
        const r = await importFeed(uni, feed, { now, fetchText, tagger });
        Object.assign(feed, { lastImportedAt: new Date(), lastCount: r.upcoming, lastError: '' });
        results.push({ domain: uni.domain, url: feed.url, ok: true, ...r });
      } catch (err) {
        Object.assign(feed, { lastImportedAt: new Date(), lastError: String(err.message).slice(0, 300) });
        results.push({ domain: uni.domain, url: feed.url, ok: false, error: err.message });
      }
    }
    await uni.save();
  }
  return results;
}

// Once a day (first run a minute after start-up)
let running = false;
function start() {
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const results = await importAll();
      results.forEach((r) => console.log(r.ok ? `Campus events ${r.domain}: ${r.upcoming} upcoming (+${r.added}, ~${r.updated}, -${r.removed})` : `Campus events ${r.domain} failed: ${r.error}`));
    } catch (err) {
      console.error('Campus event import failed:', err.message);
    } finally {
      running = false;
    }
  };
  setTimeout(run, 60 * 1000).unref();
  setInterval(run, DAY_MS).unref();
}

// --- Who sees what ---
// A student's university, if they verified with its email (only then do they see its events)
async function universityOf(user) {
  if (!user?.verified || !user.universityDomain) return null;
  return University.findOne({ domain: String(user.universityDomain).toLowerCase() }).lean();
}

// Where an event stands on the map: near the campus centre, a stable spot per event
function campusSpot(university, event) {
  if (typeof university?.lat !== 'number' || typeof university?.lng !== 'number') return null;
  return offsetPoint({ lat: university.lat, lng: university.lng }, 40, 450, seeded(event.uid || String(event._id)));
}

module.exports = {
  DEFAULT_UNIVERSITIES,
  WINDOW_DAYS,
  CARD_NAMES,
  ensureDefaultUniversities,
  keywordTags,
  tagBatch,
  tagEvents,
  importFeed,
  importAll,
  start,
  universityOf,
  campusSpot,
};
