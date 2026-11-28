// Students connect their own university's calendar (Find > University > Connect it):
//   findFeed(link)     their school's events page (or a direct .ics / RSS link) -> the feed and a preview
//   hostMatches        the feed is on the university's own website (e.g. events.ku.edu for ku.edu)
//   approveRequest     add the feed, look up the campus location and time zone, import, tell the student
// Fetching is safe for links typed by anyone: only public http(s) addresses (on Render, names that
// resolve to private addresses are refused too), redirects are checked one by one, and size and time
// are limited.
const dns = require('node:dns').promises;
const net = require('node:net');
const University = require('../models/University');
const Notification = require('../models/Notification');
const { parseFeed } = require('./calendarFeeds');
const DOMAINS = require('../data/universities.json');

const FETCH_TIMEOUT_MS = 10000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const MAX_CANDIDATES = 8;
const { WINDOW_DAYS } = require('./campusEvents'); // the preview counts what the import will bring in
const DAY_MS = 24 * 3600e3;

const live = () => Boolean(process.env.RENDER || process.env.NODE_ENV === 'production');
const PRIVATE_V4 = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;
const isPrivateIp = (ip) => (net.isIPv6(ip) ? /^(::1|fc|fd|fe80|::ffff:(127|10|192\.168)\.)/i.test(ip) : PRIVATE_V4.test(ip));

// -> '' when the address may be fetched, otherwise why not
async function urlProblem(raw) {
  let url;
  try {
    url = new URL(String(raw || '').trim());
  } catch {
    return 'Paste the full link, starting with https://';
  }
  if (!['http:', 'https:'].includes(url.protocol)) return 'The link must start with https://';
  if (!live()) return ''; // on a laptop local addresses are fine (tests use them)
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (/^localhost$/i.test(host) || (net.isIP(host) && isPrivateIp(host))) return 'That isn’t a public website';
  try {
    const addresses = await dns.lookup(host, { all: true });
    if (!addresses.length || addresses.some((a) => isPrivateIp(a.address))) return 'That isn’t a public website';
  } catch {
    return 'We couldn’t find that website';
  }
  return '';
}

// Downloads a public page or feed, following redirects only to other public addresses.
// -> { text, url (after redirects), type (content type) }; throws with a message people can read
async function safeFetch(raw) {
  let url = String(raw).trim().replace(/^webcal:\/\//i, 'https://');
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const problem = await urlProblem(url);
    if (problem) throw new Error(problem);
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Groupites calendar setup', Accept: 'text/calendar, application/rss+xml, application/atom+xml, text/xml, text/html;q=0.9, */*;q=0.5' },
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = new URL(res.headers.get('location'), url).href;
      continue;
    }
    if (!res.ok) throw new Error(`That page answered ${res.status}`);
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new Error('That page is too big');
    return { text, url, type: res.headers.get('content-type') || '' };
  }
  throw new Error('That link redirects too many times');
}

const looksLikeIcal = (text) => /BEGIN:VCALENDAR/.test(text);
const looksLikeRss = (text) => /<(rss|feed|rdf:RDF)[\s>]/i.test(text.slice(0, 2000));

// Feed links on an HTML page: <link rel="alternate" type="...rss/atom/calendar"> and links that
// look like calendar feeds (.ics, webcal:, ical, rss, feed). -> absolute URLs, best first
function feedLinksIn(html, pageUrl) {
  const found = [];
  const add = (href, score) => {
    if (!href) return;
    try {
      const abs = new URL(href.replace(/&amp;/g, '&').trim().replace(/^webcal:\/\//i, 'https://'), pageUrl).href;
      if (/^https?:/i.test(abs) && !found.some((f) => f.url === abs)) found.push({ url: abs, score });
    } catch {
      /* not a link */
    }
  };
  const attr = (tag, name) => new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i').exec(tag)?.[1];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const type = attr(tag, 'type') || '';
    if (/calendar/i.test(type)) add(attr(tag, 'href'), 3);
    else if (/rss|atom/i.test(type)) add(attr(tag, 'href'), 2);
  }
  for (const [tag] of html.matchAll(/<a\b[^>]*>/gi)) {
    const href = attr(tag, 'href') || '';
    if (/^webcal:|\.ics(\?|#|$)|[?&](format|type)=ical|icalendar|\/ical\b/i.test(href)) add(href, 3);
    else if (/\.rss(\?|$)|\/rss\b|rss\.xml|\/feed\b|atom\.xml|calendar\.xml/i.test(href)) add(href, 1);
  }
  return found.sort((a, b) => b.score - a.score).slice(0, MAX_CANDIDATES).map((f) => f.url);
}

const typeOf = (text) => (looksLikeIcal(text) ? 'ical' : 'rss');

// The calendar's own time zone, when it says (X-WR-TIMEZONE or a TZID)
function feedTimezone(text) {
  const zone = /X-WR-TIMEZONE:([^\r\n]+)/.exec(text)?.[1]?.trim() || /TZID[=:]([^;:\r\n]+)/.exec(text)?.[1]?.trim();
  return validZone(zone) ? zone : '';
}
function validZone(zone) {
  if (!zone) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

// Upcoming events in a feed -> { count, titles (first 3, soonest first) }
function previewOf(events, now = new Date()) {
  const until = new Date(now.getTime() + WINDOW_DAYS * DAY_MS);
  const upcoming = events.filter((e) => e.start < until && (e.end || e.start) >= now).sort((a, b) => a.start - b.start);
  return { count: upcoming.length, titles: upcoming.slice(0, 3).map((e) => e.title) };
}

const NOT_FOUND = 'We couldn’t find a calendar feed on that page. Look for a “Subscribe” or “Add to calendar” button and paste that link instead.';

// A student's link -> { feedUrl, type, timezone, preview } or { error }
async function findFeed(link, { now = new Date(), fetcher = safeFetch } = {}) {
  let page;
  try {
    page = await fetcher(link);
  } catch (err) {
    return { error: err.message || 'We couldn’t open that link' };
  }
  const tryFeed = (text, url) => {
    if (!looksLikeIcal(text) && !looksLikeRss(text)) return null;
    const type = typeOf(text);
    let events = [];
    try {
      events = parseFeed(text, type);
    } catch {
      return null;
    }
    const preview = previewOf(events, now);
    return preview.count ? { feedUrl: url, type, timezone: feedTimezone(text), preview } : null;
  };
  const direct = tryFeed(page.text, page.url);
  if (direct) return direct;
  if (looksLikeIcal(page.text) || looksLikeRss(page.text)) return { error: 'That calendar has no upcoming events right now.' };
  for (const candidate of feedLinksIn(page.text, page.url)) {
    try {
      const feed = await fetcher(candidate);
      const found = tryFeed(feed.text, feed.url);
      if (found) return found;
    } catch {
      /* try the next one */
    }
  }
  return { error: NOT_FOUND };
}

// Is the feed on the university's own website? (ku.edu, events.ku.edu, calendar.ku.edu ...)
function hostMatches(feedUrl, domain) {
  try {
    const host = new URL(feedUrl).hostname.toLowerCase();
    const d = String(domain || '').toLowerCase();
    return Boolean(d) && (host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

// --- Where the campus is, and its time zone ---
const US_STATE_ZONES = {
  Alabama: 'America/Chicago', Alaska: 'America/Anchorage', Arizona: 'America/Phoenix', Arkansas: 'America/Chicago', California: 'America/Los_Angeles',
  Colorado: 'America/Denver', Connecticut: 'America/New_York', Delaware: 'America/New_York', 'District of Columbia': 'America/New_York', Florida: 'America/New_York',
  Georgia: 'America/New_York', Hawaii: 'Pacific/Honolulu', Idaho: 'America/Boise', Illinois: 'America/Chicago', Indiana: 'America/Indiana/Indianapolis',
  Iowa: 'America/Chicago', Kansas: 'America/Chicago', Kentucky: 'America/New_York', Louisiana: 'America/Chicago', Maine: 'America/New_York',
  Maryland: 'America/New_York', Massachusetts: 'America/New_York', Michigan: 'America/Detroit', Minnesota: 'America/Chicago', Mississippi: 'America/Chicago',
  Missouri: 'America/Chicago', Montana: 'America/Denver', Nebraska: 'America/Chicago', Nevada: 'America/Los_Angeles', 'New Hampshire': 'America/New_York',
  'New Jersey': 'America/New_York', 'New Mexico': 'America/Denver', 'New York': 'America/New_York', 'North Carolina': 'America/New_York', 'North Dakota': 'America/Chicago',
  Ohio: 'America/New_York', Oklahoma: 'America/Chicago', Oregon: 'America/Los_Angeles', Pennsylvania: 'America/New_York', 'Rhode Island': 'America/New_York',
  'South Carolina': 'America/New_York', 'South Dakota': 'America/Chicago', Tennessee: 'America/Chicago', Texas: 'America/Chicago', Utah: 'America/Denver',
  Vermont: 'America/New_York', Virginia: 'America/New_York', Washington: 'America/Los_Angeles', 'West Virginia': 'America/New_York', Wisconsin: 'America/Chicago', Wyoming: 'America/Denver',
};
const COUNTRY_ZONES = {
  in: 'Asia/Kolkata', gb: 'Europe/London', ie: 'Europe/Dublin', de: 'Europe/Berlin', fr: 'Europe/Paris', es: 'Europe/Madrid', it: 'Europe/Rome', nl: 'Europe/Amsterdam',
  jp: 'Asia/Tokyo', kr: 'Asia/Seoul', cn: 'Asia/Shanghai', sg: 'Asia/Singapore', ae: 'Asia/Dubai', pk: 'Asia/Karachi', bd: 'Asia/Dhaka', ng: 'Africa/Lagos',
  za: 'Africa/Johannesburg', eg: 'Africa/Cairo', ke: 'Africa/Nairobi', nz: 'Pacific/Auckland', ph: 'Asia/Manila', tr: 'Europe/Istanbul', se: 'Europe/Stockholm',
};

// -> the time zone from the feed, else the US state / country, else ''
function timezoneFor({ feedZone, state, countryCode }) {
  if (validZone(feedZone)) return feedZone;
  if (countryCode === 'us' && US_STATE_ZONES[state]) return US_STATE_ZONES[state];
  return COUNTRY_ZONES[countryCode] || '';
}

// The campus on OpenStreetMap (Nominatim; one request, only when a calendar is approved)
// -> { lat, lng, state, countryCode } or null
async function lookupPlace(name, { fetcher = fetch } = {}) {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=1&q=${encodeURIComponent(name)}`;
    const res = await fetcher(url, { headers: { 'User-Agent': 'Groupites calendar setup' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const [hit] = await res.json();
    if (!hit) return null;
    return { lat: Number(hit.lat), lng: Number(hit.lon), state: hit.address?.state || '', countryCode: String(hit.address?.country_code || '').toLowerCase() };
  } catch {
    return null;
  }
}

// Fills in a university's map location and time zone when they're missing (not saved here)
async function locate(uni, { feedZone = '', place = lookupPlace } = {}) {
  if (typeof uni.lat === 'number' && uni.timezone) return uni;
  const found = await place(uni.name);
  if (found && typeof uni.lat !== 'number') Object.assign(uni, { lat: found.lat, lng: found.lng });
  if (!uni.timezone) uni.timezone = timezoneFor({ feedZone, state: found?.state, countryCode: found?.countryCode });
  return uni;
}

// A university an admin added by hand: look up where it is and its time zone (from its feed if
// the feed says) in the background, so the form answers straight away
function locateLater(domain, feedUrl, { place = lookupPlace, fetcher = safeFetch } = {}) {
  return (async () => {
    const uni = await University.findOne({ domain });
    if (!uni || (typeof uni.lat === 'number' && uni.timezone)) return uni;
    let feedZone = '';
    try {
      feedZone = feedTimezone((await fetcher(feedUrl)).text);
    } catch {
      /* the time zone then comes from the state or country */
    }
    await locate(uni, { feedZone, place });
    await uni.save();
    return uni;
  })().catch((err) => console.error('Could not locate the university:', err.message));
}

// Approve a request (automatically or by an admin): the university gets the feed, a map location
// and a time zone, events are imported and tagged, and the student is told. -> the University
async function approveRequest(request, { by = 'auto', place = lookupPlace, importer } = {}) {
  let uni = await University.findOne({ domain: request.domain });
  if (!uni) uni = new University({ domain: request.domain, name: request.universityName || DOMAINS[request.domain] || request.domain });
  if (!uni.calendarFeeds.some((f) => f.url === request.feedUrl)) {
    uni.calendarFeeds.push({ url: request.feedUrl, type: request.feedType, addedBy: by === 'auto' ? `student (auto): ${request.studentName}` : by });
  }
  await locate(uni, { feedZone: request.timezone, place });
  await uni.save();
  Object.assign(request, { status: 'approved', decidedBy: by, decidedAt: new Date() });
  await request.save();
  await Notification.create({
    user: request.user,
    type: 'calendar_connected',
    text: `${uni.name}'s calendar is connected. Its events are in Find › University.`,
  });
  require('./notify').ping?.(null, request.user, 'calendar_connected');
  // Import (and AI-tag) in the background so the answer is quick
  const run = importer || (() => require('./campusEvents').importAll({ domain: uni.domain }));
  Promise.resolve()
    .then(run)
    .catch((err) => console.error('Could not import the new calendar:', err.message));
  return uni;
}

module.exports = { findFeed, feedLinksIn, hostMatches, timezoneFor, lookupPlace, locate, locateLater, feedTimezone, approveRequest, urlProblem, safeFetch, previewOf, NOT_FOUND };
