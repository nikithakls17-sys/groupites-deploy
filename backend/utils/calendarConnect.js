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
const MAX_BYTES = 8 * 1024 * 1024; // big universities' feeds can be ~5 MB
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

const NOT_FOUND = 'We couldn’t find a calendar on that page. Try the page that lists your university’s events, or its “Subscribe” link.';

// Any link people paste: webcal:// becomes https://, anything after # goes, https:// is added
function cleanLink(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  s = s.replace(/^webcals?:\/\//i, 'https://');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    u.hash = '';
    return u.href;
  } catch {
    return s;
  }
}

// Calendar systems universities use, recognised from any of their links -> [{ system, name, feed }]
//   25Live Publisher  25livepub.collegenet.com/calendars/<name>(.ics/.rss/...)
//   Trumba            trumba.com/calendars/<name>(.ics/...)
//   Campus Labs Engage <school>.campuslabs.com/engage/...
function systemFeedsFromUrl(raw) {
  const url = cleanLink(raw);
  const out = [];
  let m = /25livepub\.collegenet\.com\/(?:calendars\/)?([a-z0-9_-]+?)(?:\.(?:ics|rss|html|xml|json|aspx))?(?:[/?#]|$)/i.exec(url);
  if (m && !/^(scripts|images|hash.*|favicon|s|collegenet)$/i.test(m[1])) out.push({ system: '25live', name: m[1].toLowerCase(), feed: `https://25livepub.collegenet.com/calendars/${m[1]}.ics` });
  m = /trumba\.com\/calendars\/([a-z0-9_.-]+?)(?:\.(?:ics|rss|html|xml|json))?(?:[/?#]|$)/i.exec(url);
  if (m) out.push({ system: 'trumba', name: m[1].toLowerCase(), feed: `https://www.trumba.com/calendars/${m[1]}.ics` });
  m = /\/\/([a-z0-9-]+)\.campuslabs\.com\/engage/i.exec(url);
  if (m) {
    out.push({ system: 'engage', name: m[1].toLowerCase(), feed: `https://${m[1]}.campuslabs.com/engage/events.ics` });
    out.push({ system: 'engage', name: m[1].toLowerCase(), feed: `https://${m[1]}.campuslabs.com/engage/events.rss` });
  }
  return out;
}

// Calendars embedded in a page (scripts, iframes, links) or the page's own system -> [{ system, name, feed }]
//   25Live / Trumba "spuds": <script src=".../spuds.js"> with webName: "ucmo-calendar"
//   Localist:  <site>/calendar.ics      LiveWhale: <site>/live/ical/events
function systemFeedsFromPage(html, pageUrl) {
  const out = [];
  const add = (x) => !out.some((o) => o.feed === x.feed) && out.push(x);
  const webNames = [...html.matchAll(/webName\s*:\s*["']([a-z0-9_.-]+)["']/gi)].map((m) => m[1]);
  const is25 = /25livepub\.collegenet\.com/i.test(html);
  const isTrumba = /trumba\.com\/(scripts|calendars)/i.test(html);
  for (const name of webNames) {
    if (is25) add({ system: '25live', name: name.toLowerCase(), feed: `https://25livepub.collegenet.com/calendars/${name}.ics` });
    if (isTrumba || !is25) add({ system: 'trumba', name: name.toLowerCase(), feed: `https://www.trumba.com/calendars/${name}.ics` });
  }
  for (const [link] of html.matchAll(/(?:https?:)?\/\/(?:[a-z0-9-]+\.)*(?:25livepub\.collegenet\.com|trumba\.com|campuslabs\.com)\/[^"'\s<>)]+/gi)) {
    systemFeedsFromUrl(link.startsWith('//') ? `https:${link}` : link).forEach(add);
  }
  let origin = '';
  try {
    origin = new URL(pageUrl).origin;
  } catch {
    /* no origin */
  }
  if (origin && /LOCALIST_SETTINGS|content="Localist"|localist-images|localist-customer/i.test(html)) add({ system: 'localist', name: new URL(origin).hostname, feed: `${origin}/calendar.ics` });
  if (origin && /LiveWhale/i.test(html)) add({ system: 'livewhale', name: new URL(origin).hostname, feed: `${origin}/live/ical/events` });
  return out;
}

// A feed's text -> { type, timezone, preview } when it has upcoming events, else null
function readFeed(text, now) {
  if (!looksLikeIcal(text) && !looksLikeRss(text)) return null;
  const type = typeOf(text);
  let events = [];
  try {
    events = parseFeed(text, type);
  } catch {
    return null;
  }
  const preview = previewOf(events, now);
  return preview.count ? { type, timezone: feedTimezone(text), preview } : null;
}

// A link people paste (events page, subscribe link, webcal://, a known system's page) ->
// { feedUrl, type, timezone, preview, system, name } or { error }
async function findFeed(link, { now = new Date(), fetcher = safeFetch, maxTries = MAX_CANDIDATES } = {}) {
  const url = cleanLink(link);
  if (!url) return { error: 'Paste a link first' };
  const tried = new Set();
  const attempt = async ({ feed, system = '', name = '' }) => {
    if (tried.has(feed) || tried.size >= maxTries + 4) return null;
    tried.add(feed);
    try {
      const res = await fetcher(feed);
      const found = readFeed(res.text, now);
      return found ? { feedUrl: feed, system, name, ...found } : null;
    } catch {
      return null;
    }
  };
  // 1. A known system's link: build its feed straight away
  for (const c of systemFeedsFromUrl(url)) {
    const found = await attempt(c);
    if (found) return found;
  }
  // 2. The link itself
  let page;
  try {
    page = await fetcher(url);
  } catch (err) {
    return { error: err.message || 'We couldn’t open that link' };
  }
  tried.add(url);
  const direct = readFeed(page.text, now);
  if (direct) return { feedUrl: page.url, system: systemFeedsFromUrl(page.url)[0]?.system || '', name: systemFeedsFromUrl(page.url)[0]?.name || '', ...direct };
  if (looksLikeIcal(page.text) || looksLikeRss(page.text)) return { error: 'That calendar has no upcoming events right now.' };
  // 3. Calendars embedded in the page (25Live / Trumba / Localist / LiveWhale), then plain feed links
  for (const c of systemFeedsFromPage(page.text, page.url)) {
    const found = await attempt(c);
    if (found) return found;
  }
  for (const feed of feedLinksIn(page.text, page.url)) {
    const known = systemFeedsFromUrl(feed)[0];
    const found = await attempt(known || { feed });
    if (found) return found;
  }
  return { error: NOT_FOUND };
}

// --- Finding a university's calendar by itself (when a student verifies there) ---
const SYSTEMS = ['25live', 'trumba', 'localist', 'livewhale', 'engage'];
const COMMON_WORDS = new Set(['university', 'college', 'state', 'institute', 'technology', 'school', 'community', 'the', 'of', 'and', 'at', 'for', 'campus', 'calendar', 'events']);

// Does a calendar's name (e.g. "ucmo-calendar") belong to this university (ucmo.edu, "University of Central Missouri")?
function nameMatches(name, domain, universityName = '') {
  const n = String(name || '').toLowerCase();
  if (!n) return false;
  const base = String(domain || '').toLowerCase().split('.')[0];
  if (base.length >= 3 && n.includes(base)) return true;
  if (base.length === 2 && new RegExp(`(^|[^a-z])${base}([^a-z]|$)`).test(n)) return true;
  const words = String(universityName).toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 5 && !COMMON_WORDS.has(w));
  return words.some((w) => n.includes(w));
}

// Can it connect straight away? On the university's own website, or a known calendar system whose
// calendar is named after the university. Anything else waits for an admin.
function trusted(found, domain, universityName) {
  if (hostMatches(found.feedUrl, domain)) return true;
  return SYSTEMS.includes(found.system) && nameMatches(found.name, domain, universityName);
}

// The usual places a university keeps its events
const discoveryPages = (domain) => [`https://www.${domain}/calendar`, `https://${domain}/calendar`, `https://calendar.${domain}`, `https://events.${domain}`, `https://www.${domain}/events`, `https://${domain}/events`];

// -> the first working feed { feedUrl, ..., page } or null. onStep(page) reports progress.
async function autoDiscover(domain, { fetcher = safeFetch, now = new Date(), onStep } = {}) {
  for (const page of discoveryPages(domain)) {
    await onStep?.(page);
    const found = await findFeed(page, { fetcher, now, maxTries: 4 });
    if (!found.error) return { ...found, page };
  }
  return null;
}

// A student just verified at a university with no calendar: look for it in the background.
// Found and trusted -> connected for everyone ("We found your campus calendar!"); found but not
// trusted -> an admin request; nothing -> the student can paste a link or ask us.
// University.discovery shows the progress. -> the final status (for tests)
async function discoverFor(domain, user, { fetcher = safeFetch, place = lookupPlace, importer, force = false } = {}) {
  // CALENDAR_DISCOVERY=off (the test backend): tests verify made-up and real university addresses
  // and must not go and crawl those websites
  if (process.env.CALENDAR_DISCOVERY === 'off' && !force) return 'off';
  domain = String(domain || '').toLowerCase();
  let uni = await University.findOne({ domain });
  if (uni?.calendarFeeds?.length) return 'connected';
  if (uni?.discovery?.status === 'searching' && Date.now() - new Date(uni.discovery.at).getTime() < 2 * 60000) return 'searching';
  if (!uni) uni = new University({ domain, name: DOMAINS[domain] || domain });
  uni.discovery = { status: 'searching', at: new Date(), step: '' };
  await uni.save();
  const setStep = (step) => University.updateOne({ domain }, { 'discovery.step': step });
  let found = null;
  try {
    found = await autoDiscover(domain, { fetcher, onStep: setStep });
  } catch (err) {
    console.error('Calendar discovery failed:', err.message);
  }
  if (!found) {
    await University.updateOne({ domain }, { discovery: { status: 'failed', at: new Date(), step: '' } });
    return 'failed';
  }
  const CalendarRequest = require('../models/CalendarRequest');
  const student = user ? await require('../models/User').findById(user).select('name').lean() : null;
  const request = await CalendarRequest.create({
    user: user || undefined,
    studentName: student?.name || '',
    domain,
    universityName: uni.name,
    pageUrl: found.page,
    feedUrl: found.feedUrl,
    feedType: found.type,
    timezone: found.timezone,
    preview: found.preview,
    source: 'discovered',
  });
  if (trusted(found, domain, uni.name)) {
    await approveRequest(request, { by: 'auto-discover', place, importer, message: `We found your campus calendar! ${uni.name}'s events are in Find › University.` });
    await University.updateOne({ domain }, { discovery: { status: 'found', at: new Date(), step: '', feedUrl: found.feedUrl } });
    return 'found';
  }
  await University.updateOne({ domain }, { discovery: { status: 'pending', at: new Date(), step: '', feedUrl: found.feedUrl } });
  return 'pending';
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
async function approveRequest(request, { by = 'auto', place = lookupPlace, importer, message } = {}) {
  let uni = await University.findOne({ domain: request.domain });
  if (!uni) uni = new University({ domain: request.domain, name: request.universityName || DOMAINS[request.domain] || request.domain });
  if (request.feedUrl && !uni.calendarFeeds.some((f) => f.url === request.feedUrl)) {
    uni.calendarFeeds.push({ url: request.feedUrl, type: request.feedType, addedBy: by === 'auto' ? `student (auto): ${request.studentName}` : by === 'auto-discover' ? 'found automatically' : by });
  }
  await locate(uni, { feedZone: request.timezone, place });
  await uni.save();
  Object.assign(request, { status: 'approved', decidedBy: by, decidedAt: new Date() });
  await request.save();
  if (request.user) {
    await Notification.create({
      user: request.user,
      type: 'calendar_connected',
      text: message || `${uni.name}'s calendar is connected. Its events are in Find › University.`,
    });
    require('./notify').ping?.(null, request.user, 'calendar_connected');
  }
  if (!request.feedUrl) return uni; // "Ask us to connect my school": an admin adds the feed by hand
  // Import (and AI-tag) in the background so the answer is quick
  const run = importer || (() => require('./campusEvents').importAll({ domain: uni.domain }));
  Promise.resolve()
    .then(run)
    .catch((err) => console.error('Could not import the new calendar:', err.message));
  return uni;
}

module.exports = { findFeed, cleanLink, systemFeedsFromUrl, systemFeedsFromPage, nameMatches, trusted, autoDiscover, discoverFor, discoveryPages, feedLinksIn, hostMatches, timezoneFor, lookupPlace, locate, locateLater, feedTimezone, approveRequest, urlProblem, safeFetch, previewOf, NOT_FOUND };
