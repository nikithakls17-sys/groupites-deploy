// University calendars: reading iCal / RSS, the daily import (new, changed, removed, past), AI
// tagging with the keyword fallback, "Happening at ..." for verified students only, admin feeds,
// map pins and the "Find people to go with" draft. Uses scripts/fixtures/sample-calendar.ics,
// never the live feed. Run with the backend running:
//   node scripts/test-campus-events.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const ai = require('../utils/ai');
const feeds = require('../utils/calendarFeeds');
const campus = require('../utils/campusEvents');
const University = require('../models/University');
const CampusEvent = require('../models/CampusEvent');
const User = require('../models/User');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
const DOMAIN = `campus-test-${Date.now()}.edu`;
const DAY = 24 * 3600e3;

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};
async function call(method, url, token, body) {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

// The sample file with {{DAY+n}} filled in as dates in Chicago, counted from `now`
function sampleIcs(now = new Date()) {
  const raw = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample-calendar.ics'), 'utf8');
  return raw.replace(/\{\{DAY([+-]\d+)\}\}/g, (_, n) => {
    const d = new Date(now.getTime() + Number(n) * DAY);
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
    return `${p.year}${p.month}${p.day}`;
  });
}

(async () => {
  const now = new Date();
  const text = sampleIcs(now);

  // --- Reading the feed ---
  const parsed = feeds.parseIcal(text);
  check(parsed.length === 6, `all 6 sample events are read (${parsed.length})`);
  const jam = parsed.find((e) => e.title === 'Open Guitar Jam');
  check(jam && jam.description === 'Organization: MUSIC CLUB\nBring your guitar, we have amps & snacks.', 'folded lines, HTML, \\, and &amp; are cleaned up');
  check(jam && jam.location === 'Union 237A' && jam.link.includes('eventid'), 'place and official link are kept');
  const chicagoHour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hourCycle: 'h23' }).format(jam.start));
  check(chicagoHour === 18, 'times in the calendar’s time zone are read correctly (6 pm in Chicago)');
  const deadline = parsed.find((e) => e.title === 'Last Day to Drop Classes');
  check(deadline?.allDay === true, 'all-day events are recognised');
  check(parsed.find((e) => e.title === 'Hackathon Kickoff')?.link === 'https://www.example.edu/hackathon', 'URL works as the official link too');
  const rss = feeds.parseRss(`<rss><channel><item><title>Poetry &amp; Pizza</title><link>https://x.edu/e/1</link><guid>e1</guid><pubDate>${new Date(now.getTime() + DAY).toUTCString()}</pubDate><description><![CDATA[<p>Read a poem</p>]]></description></item></channel></rss>`);
  check(rss.length === 1 && rss[0].title === 'Poetry & Pizza' && rss[0].description === 'Read a poem', 'RSS feeds are read too');
  check(feeds.guessType('https://a.edu/cal.ics') === 'ical' && feeds.guessType('https://a.edu/feed', '<rss>') === 'rss', 'the feed type can be guessed');

  // --- Tagging: AI with checks, keyword fallback ---
  const realAsk = ai.askJSON;
  const realConfigured = ai.isConfigured;
  ai.isConfigured = () => true;
  ai.askJSON = async () => ({ data: { events: [{ i: 0, cards: ['Music', 'Underwater Basket Weaving'], tags: ['Guitar', 'Made Up Tag'] }] }, model: 'test' });
  let tags = await campus.tagBatch([jam], ['Guitar', 'Hiking']);
  check(tags[0].source === 'ai' && tags[0].cards.join() === 'Music' && tags[0].tags.join() === 'Guitar', 'AI tags are kept only when they are our cards and tags');
  ai.askJSON = async () => {
    throw new Error('AI is busy');
  };
  tags = await campus.tagBatch([jam], ['Guitar', 'Hiking']);
  check(tags[0].source === 'keywords' && tags[0].cards.includes('Music') && tags[0].tags.includes('Guitar'), 'if the AI fails, keyword matching tags it (guitar → Music, Guitar)');

  // --- Importing (fake fetch, fixed now) ---
  await mongoose.connect(process.env.MONGO_URI);
  const uni = await University.create({ domain: DOMAIN, name: 'Test University', short: 'TU', lat: 38.7583, lng: -93.7396, calendarFeeds: [{ url: 'https://example.edu/cal.ics', type: 'ical' }] });
  const feed = uni.calendarFeeds[0];
  let feedText = text;
  const fetchText = async () => feedText;
  let r = await campus.importFeed(uni, feed, { now, fetchText });
  const stored = await CampusEvent.find({ domain: DOMAIN }).lean();
  const titles = stored.map((e) => e.title).sort();
  check(r.added === 4 && stored.length === 4, `the next 30 days are imported (${titles.join(', ')})`);
  check(!titles.includes("Yesterday's Bake Sale") && !titles.includes('Spring Concert'), 'past events and events more than 30 days away are skipped');
  check(stored.every((e) => e.tagSource === 'keywords'), 'the AI being down still tags every event (keywords)');
  check(stored.find((e) => e.title === 'Sunset Hike at Pertle Springs')?.cards.includes('Outdoors'), 'the hike is tagged Outdoors');

  r = await campus.importFeed(uni, feed, { now, fetchText });
  check(r.added === 0 && r.updated === 0 && (await CampusEvent.countDocuments({ domain: DOMAIN })) === 4, 'importing again adds no duplicates');
  feedText = text.replace('SUMMARY:Open Guitar Jam', 'SUMMARY:Open Guitar & Bass Jam');
  r = await campus.importFeed(uni, feed, { now, fetchText });
  check(r.updated === 1 && (await CampusEvent.exists({ domain: DOMAIN, title: 'Open Guitar & Bass Jam' })), 'a changed event is updated (and only it is re-tagged)');
  feedText = text.replace(/BEGIN:VEVENT\r?\nSUMMARY:Last Day to Drop Classes[\s\S]*?END:VEVENT\r?\n/, '');
  r = await campus.importFeed(uni, feed, { now, fetchText });
  check(!(await CampusEvent.exists({ domain: DOMAIN, title: 'Last Day to Drop Classes' })), 'an event removed from the calendar is removed here');
  r = await campus.importFeed(uni, feed, { now: new Date(now.getTime() + 3 * DAY), fetchText });
  check(!(await CampusEvent.exists({ domain: DOMAIN, uid: 'http://uid.trumba.com/event/1001' })), 'events that are over are deleted');
  ai.askJSON = realAsk;
  ai.isConfigured = realConfigured;

  // Back to the full sample for the API checks
  feedText = text;
  await campus.importFeed(uni, feed, { now, fetchText, tagger: async (evs) => evs.map((e) => campus.keywordTags(e, ['Guitar', 'Hiking'])) });

  // --- Happening at ... (verified students of that university only) ---
  const sign = (u) => jwt.sign({ id: u._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const student = await User.create({
    email: `student@${DOMAIN}`, password: 'x', name: 'Test Student', verified: true, universityDomain: DOMAIN,
    interests: ['Hiking'], lat: 38.76, lng: -93.74, city: 'Warrensburg',
  });
  const outsider = await User.create({ email: `outsider-${Date.now()}@example.com`, password: 'x', name: 'Not Verified', verified: false, universityDomain: DOMAIN, lat: 38.76, lng: -93.74 });
  const admin = await User.create({ email: `admin-${Date.now()}@example.com`, password: 'x', name: 'Test Admin', role: 'admin' });
  const [ts, to, ta] = [sign(student), sign(outsider), sign(admin)];
  try {
    const month = await call('GET', '/api/campus-events?range=month', ts);
    check(month.status === 200 && month.data.university?.short === 'TU', '"Happening at TU" for a verified student there');
    const ev = month.data.events || [];
    check(ev.length === 4, `this month: 4 events (${ev.length})`);
    check(ev[0]?.title === 'Sunset Hike at Pertle Springs' && ev[0].fits && /Hiking/.test(ev[0].why), 'events that fit my skills come first, marked "Fits your interests"');
    const rest = ev.filter((e) => !e.fits).map((e) => new Date(e.start).getTime());
    check(rest.every((t, i) => i === 0 || rest[i - 1] <= t), 'then the rest, soonest first');
    check(ev.every((e) => 'link' in e && 'location' in e && e.start), 'each event has date, place and link');
    const week = await call('GET', '/api/campus-events?range=week', ts);
    check(!week.data.events.some((e) => e.title === 'Sunset Hike at Pertle Springs') && week.data.events.length === 3, 'This week leaves out the hike 12 days away');
    const music = await call('GET', '/api/campus-events?range=month&card=Music', ts);
    check(music.data.events.length >= 1 && music.data.events.every((e) => e.cards.includes('Music')), 'filtering by card works');
    check(month.data.cards.includes('Outdoors') && month.data.cards.includes('Music'), 'the card filters offered come from the events');
    const notVerified = await call('GET', '/api/campus-events', to);
    check(notVerified.data.university === null && notVerified.data.reason === 'verify' && notVerified.data.events.length === 0, 'students who are not verified see no events (and are asked to verify)');
    const taylor = await call('POST', '/api/auth/login', null, { email: 'user13@seed.test', password: 'Password123' });
    const other = await call('GET', '/api/campus-events?range=month', taylor.data.token);
    check(!(other.data.events || []).some((e) => e.title === 'Sunset Hike at Pertle Springs'), 'students from another university never see these events');
    check((await call('GET', '/api/campus-events?range=year', ts)).status === 400, 'an unknown range is rejected');
    check((await call('GET', '/api/campus-events')).status === 401, 'campus events need a login');

    // --- On the map: special "Campus event" pins near campus ---
    const map = await call('GET', '/api/map?bbox=-94,38.5,-93.5,39', ts);
    check(Array.isArray(map.data.campus) && map.data.campus.length >= 2, `campus events show on the map (${map.data.campus?.length})`);
    check(map.data.campus.every((e) => Math.abs(e.lat - 38.7583) < 0.01 && Math.abs(e.lng + 93.7396) < 0.01), 'they stand near the campus');
    check(!map.data.campus.some((e) => e.title === 'Sunset Hike at Pertle Springs'), 'only the next 7 days on the map');
    check(((await call('GET', '/api/map?bbox=-94,38.5,-93.5,39', to)).data.campus || []).length === 0, 'not on the map for students who are not verified');

    // --- Admin: feeds for any university, Refresh ---
    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/calendar' });
      res.end(text);
    });
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    const feedUrl = `http://127.0.0.1:${server.address().port}/sample.ics`;
    check((await call('GET', '/api/admin/calendars', ts)).status === 403, 'only admins can manage calendars');
    check((await call('POST', '/api/admin/calendars/feeds', ta, { domain: DOMAIN, url: 'not a url' })).status === 400, 'a bad feed address is rejected');
    check((await call('POST', '/api/admin/calendars/feeds', ta, { domain: DOMAIN, url: 'ftp://x.edu/a.ics' })).status === 400, 'only http(s) feeds');
    const added = await call('POST', '/api/admin/calendars/feeds', ta, { domain: DOMAIN, url: feedUrl, type: 'ical' });
    check(added.status === 201 && added.data.feeds.some((f) => f.url === feedUrl), 'an admin can add a feed');
    check((await call('POST', '/api/admin/calendars/feeds', ta, { domain: DOMAIN, url: feedUrl })).status === 409, 'the same feed twice is refused');
    const refreshed = await call('POST', '/api/admin/calendars/refresh', ta, { domain: DOMAIN });
    const mine = (refreshed.data.results || []).find((x) => x.url === feedUrl);
    check(mine?.ok && mine.upcoming === 4, `Refresh imports it now (${mine?.upcoming} upcoming)`);
    const list = await call('GET', '/api/admin/calendars', ta);
    const listed = list.data.find((u) => u.domain === DOMAIN);
    check(listed?.feeds.find((f) => f.url === feedUrl)?.lastCount === 4 && list.data.some((u) => u.domain === 'ucmo.edu'), 'the admin list shows each feed’s last import, and UCM is set up');
    const feedId = listed.feeds.find((f) => f.url === feedUrl).id;
    const removed = await call('DELETE', `/api/admin/calendars/${DOMAIN}/feeds/${feedId}`, ta);
    check(removed.status === 200 && !removed.data.feeds.some((f) => f.url === feedUrl), 'an admin can remove a feed');
    server.close();
    const ucm = await University.findOne({ domain: 'ucmo.edu' }).lean();
    check(ucm?.calendarFeeds.some((f) => /25livepub\.collegenet\.com\/calendars\/ucmo-calendar\.ics/.test(f.url)), 'UCM’s 25Live iCal feed is set up');

    // --- "Find people to go with" and the pages ---
    const { draftFromEvent } = await import(pathToFileURL(path.join(FRONTEND, 'utils', 'campusDraft.js')).href);
    const thu = new Date(2026, 10, 26, 9); // Thursday morning
    const draft = draftFromEvent({ title: 'Open Guitar Jam', start: new Date(2026, 10, 26, 18).toISOString(), cards: ['Music'], location: 'Union 237A', link: 'https://x.edu/e' }, thu);
    check(draft.text.startsWith('Going to Open Guitar Jam today at 6pm, anyone want to come?') && draft.category === 'Music' && draft.mode === 'in-person', 'the draft says "Going to Open Guitar Jam today at 6pm, anyone want to come?"');
    const sat = draftFromEvent({ title: 'Pottery', start: new Date(2026, 10, 28, 14).toISOString(), cards: [] }, thu);
    check(/^Going to Pottery on Saturday at 2pm/.test(sat.text) && sat.category === '', 'later this week: "on Saturday at 2pm"');
    const page = read('pages/University.jsx');
    check(/Happening at/.test(page) && /Fits your interests/.test(page) && /Find people to go with/.test(page) && /Official page/.test(page), 'the University tab has the events, fits, the draft button and the official link');
    check(/'university', 'University'/.test(read('components/FindTabs.jsx')), 'Find has a University tab');
    check(/Campus event/.test(read('components/LivingMap.jsx')) && /lm-campus/.test(read('components/LivingMap.css')), 'map pins are clearly labelled "Campus event"');
    check(/<AdminCalendars/.test(read('pages/Admin.jsx')), 'the Admin page manages the calendars');
  } finally {
    await CampusEvent.deleteMany({ domain: DOMAIN });
    await University.deleteOne({ domain: DOMAIN });
    await User.deleteMany({ _id: { $in: [student._id, outsider._id, admin._id] } });
    await mongoose.disconnect();
  }

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
