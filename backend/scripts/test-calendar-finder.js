// Finding a university's calendar with as little effort as possible: any link (events page,
// subscribe link, webcal://, #...), the calendar systems universities use (25Live, Trumba,
// Localist, LiveWhale, Campus Labs Engage) recognised from their links or embedded in a page,
// auto-discovery when a student verifies, the trust rule, and "Ask us to connect my school".
// Uses fake websites (no network). Set LIVE_CALENDARS=1 to also try UCM's real pages.
// Backend must be running:
//   node scripts/test-calendar-finder.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const University = require('../models/University');
const CalendarRequest = require('../models/CalendarRequest');
const Notification = require('../models/Notification');
const c = require('../utils/calendarConnect');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
const DAY = 24 * 3600e3;

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};
async function call(method, url, token, body) {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

// A small iCal feed with upcoming events
const ics = (titles) => {
  const d = (n) => new Date(Date.now() + n * DAY).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  return `BEGIN:VCALENDAR\r\nX-WR-TIMEZONE:America/Chicago\r\n${titles.map((t, i) => `BEGIN:VEVENT\r\nUID:${i}-${t}\r\nSUMMARY:${t}\r\nDTSTART:${d(i + 1)}\r\nEND:VEVENT\r\n`).join('')}END:VCALENDAR\r\n`;
};
// A fake web: url -> text (anything else fails like a missing page)
const web = (raw) => {
  const pages = Object.fromEntries(Object.entries(raw).map(([k, v]) => [c.cleanLink(k), v]));
  return async (url) => {
    const key = c.cleanLink(url);
    if (!(key in pages)) throw new Error('404');
    return { text: pages[key], url: key };
  };
};

(async () => {
  // --- Any link people paste ---
  check(c.cleanLink('webcal://25livepub.collegenet.com/calendars/ucmo-calendar.ics') === 'https://25livepub.collegenet.com/calendars/ucmo-calendar.ics', 'webcal:// links become https://');
  check(c.cleanLink('https://25livepub.collegenet.com/calendars/ucmo-calendar#month') === 'https://25livepub.collegenet.com/calendars/ucmo-calendar', 'anything after # is ignored');
  check(c.cleanLink('calendar.ku.edu') === 'https://calendar.ku.edu/', 'a link without https:// works');

  // --- Calendar systems from their links ---
  const s25 = c.systemFeedsFromUrl('https://25livepub.collegenet.com/calendars/ucmo-calendar?view=month#x');
  check(s25[0]?.system === '25live' && s25[0].feed === 'https://25livepub.collegenet.com/calendars/ucmo-calendar.ics', '25Live: any calendar link -> its .ics');
  check(c.systemFeedsFromUrl('https://25livepub.collegenet.com/calendars/ucmo-calendar.rss')[0]?.feed === 'https://25livepub.collegenet.com/calendars/ucmo-calendar.ics', '25Live: an .rss link -> the .ics');
  check(c.systemFeedsFromUrl('https://25livepub.collegenet.com/scripts/spuds.js').length === 0, '25Live script links are not calendars');
  check(c.systemFeedsFromUrl('https://www.trumba.com/calendars/sea_campus')[0]?.feed === 'https://www.trumba.com/calendars/sea_campus.ics', 'Trumba: trumba.com/calendars/<name> -> .ics');
  check(/campuslabs\.com\/engage\/events\.ics$/.test(c.systemFeedsFromUrl('https://ku.campuslabs.com/engage/events?query=x')[0]?.feed || ''), 'Campus Labs Engage: its events feed');

  // --- Calendars embedded in a page ---
  const ucmPage = '<script src="https://25livepub.collegenet.com/scripts/spuds.js"></script><script>$Trumba.addSpud({ webName: "ucmo-calendar", spudType: "main" });</script>';
  const emb = c.systemFeedsFromPage(ucmPage, 'https://www.ucmo.edu/calendar/');
  check(emb[0]?.system === '25live' && emb[0].feed === 'https://25livepub.collegenet.com/calendars/ucmo-calendar.ics', 'an embedded 25Live calendar (like ucmo.edu/calendar) is found in the page');
  check(c.systemFeedsFromPage('<script>window.LOCALIST_SETTINGS = {}</script>', 'https://calendar.ku.edu/events')[0]?.feed === 'https://calendar.ku.edu/calendar.ics', 'Localist: <site>/calendar.ics');
  check(c.systemFeedsFromPage('<meta name="generator" content="LiveWhale Calendar"/>', 'https://calendar.missouri.edu/')[0]?.feed === 'https://calendar.missouri.edu/live/ical/events', 'LiveWhale: <site>/live/ical/events');

  // --- findFeed on a fake web ---
  const fake = web({
    'https://www.ucmo.edu/calendar': ucmPage,
    'https://25livepub.collegenet.com/calendars/ucmo-calendar.ics': ics(['Spring Concert', 'Career Fair', 'Pilates', 'Movie Night']),
  });
  for (const link of ['https://www.ucmo.edu/calendar', 'https://25livepub.collegenet.com/calendars/ucmo-calendar', 'https://25livepub.collegenet.com/calendars/ucmo-calendar#month', 'webcal://25livepub.collegenet.com/calendars/ucmo-calendar.ics']) {
    const f = await c.findFeed(link, { fetcher: fake });
    check(f.feedUrl === 'https://25livepub.collegenet.com/calendars/ucmo-calendar.ics' && f.preview.count === 4 && f.preview.titles.length === 3, `UCM: ${link} -> the 25Live feed, 4 events, 3 titles`);
  }
  const nothing = await c.findFeed('https://www.ucmo.edu/about', { fetcher: web({ 'https://www.ucmo.edu/about': '<p>About us</p>' }) });
  check(Boolean(nothing.error), 'a page with no calendar says so');

  // --- Trust ---
  check(c.trusted({ feedUrl: 'https://25livepub.collegenet.com/calendars/ucmo-calendar.ics', system: '25live', name: 'ucmo-calendar' }, 'ucmo.edu', 'University of Central Missouri'), '25Live calendar named after the university: connect now');
  check(c.trusted({ feedUrl: 'https://calendar.ku.edu/calendar.ics', system: 'localist', name: 'calendar.ku.edu' }, 'ku.edu', 'University of Kansas'), 'on the university’s own domain: connect now');
  check(!c.trusted({ feedUrl: 'https://www.trumba.com/calendars/random_club.ics', system: 'trumba', name: 'random_club' }, 'ucmo.edu', 'University of Central Missouri'), 'a calendar not named after it: an admin checks');
  check(!c.trusted({ feedUrl: 'https://evil.example.com/feed.ics', system: '', name: '' }, 'ucmo.edu', 'University of Central Missouri'), 'any other website: an admin checks');

  // --- Auto-discovery when a student verifies ---
  await mongoose.connect(process.env.MONGO_URI);
  const D1 = `found-${Date.now()}.edu`;
  const D2 = `pending-${Date.now()}.edu`;
  const D3 = `nothing-${Date.now()}.edu`;
  const student = await User.create({ email: `finder-${Date.now()}@example.com`, password: 'x', name: 'Finder Student', bio: 'b', city: 'c', state: 's', country: 'x', interests: ['music'], verified: true, universityDomain: D3, university: 'Nothing University' });
  const token = jwt.sign({ id: student._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const noop = async () => null;
  try {
    const ok = await c.discoverFor(D1, student._id, {
      force: true,
      place: noop,
      importer: async () => {},
      fetcher: web({ [`https://www.${D1}/calendar`]: '<script src="//25livepub.collegenet.com/scripts/spuds.js"></script><script>$Trumba.addSpud({ webName: "found-calendar" })</script>', 'https://25livepub.collegenet.com/calendars/found-calendar.ics': ics(['Welcome Week', 'Open Mic', 'Hackathon']) }),
    });
    const u1 = await University.findOne({ domain: D1 }).lean();
    check(ok === 'found' && u1.calendarFeeds[0]?.url === 'https://25livepub.collegenet.com/calendars/found-calendar.ics' && u1.discovery.status === 'found', 'found on <domain>/calendar and named after the school: connected by itself');
    const note = await Notification.findOne({ user: student._id, type: 'calendar_connected' }).lean();
    check(/We found your campus calendar!/.test(note?.text || ''), 'and the student is told “We found your campus calendar!”');

    const pend = await c.discoverFor(D2, null, {
      force: true,
      place: noop,
      importer: async () => {},
      fetcher: web({ [`https://events.${D2}`]: '<a href="https://www.trumba.com/calendars/some_club">Subscribe</a>', 'https://www.trumba.com/calendars/some_club.ics': ics(['Club Night']) }),
    });
    check(pend === 'pending' && (await University.findOne({ domain: D2 }).lean()).calendarFeeds.length === 0 && (await CalendarRequest.exists({ domain: D2, status: 'pending', source: 'discovered' })), 'found but not named after the school: waits for an admin');

    const steps = [];
    const none = await c.discoverFor(D3, student._id, { force: true, place: noop, importer: async () => {}, fetcher: async (u) => { steps.push(u); throw new Error('404'); } });
    check(none === 'failed' && (await University.findOne({ domain: D3 }).lean()).discovery.status === 'failed', 'nothing found: the student can paste a link or ask us');
    check(c.discoveryPages(D3).every((p) => steps.some((s) => s.startsWith(p))), `it tried <domain>/calendar, /events, events.<domain> and calendar.<domain> (${c.discoveryPages(D3).length} pages)`);

    // --- Status, and "Ask us to connect my school" ---
    const st = await call('GET', '/api/campus-events/connect/status', token);
    check(st.status === 200 && st.data.discovery.status === 'failed' && st.data.connected === false && st.data.university?.domain === D3, 'the page can show the progress (searching / found / failed)');
    const asked = await call('POST', '/api/campus-events/connect/ask', token);
    check(asked.status === 201 && (await CalendarRequest.exists({ user: student._id, source: 'ask', status: 'pending' })), '“Ask us to connect my school” makes an admin request');
    check((await call('POST', '/api/campus-events/connect/ask', token)).status === 409, 'once is enough');

    // --- The page ---
    const cc = read('components/ConnectCalendar.jsx');
    check(/Looking for \{name\}’s calendar…/.test(cc) && /\/api\/campus-events\/connect\/discover/.test(cc), 'it shows progress while we look, not a form');
    check(/Paste your university’s events page and we’ll do the rest\./.test(cc) && /Can’t find it\?/.test(cc), 'only then: one line to paste a link, tips behind “Can’t find it?”');
    check(/Ask us to connect my school/.test(cc), 'and “Ask us to connect my school”');
    check(/for every student there/.test(read('../../backend/routes/campusEvents.js')) && /Found \{preview\.preview\.count\}/.test(cc), '“Found N events” first, and a thank-you after connecting');
    check(!/How to link/.test(read('pages/MyUniversity.jsx')), 'no instructions list on the page');

    // --- Optional: UCM's real pages ---
    if (process.env.LIVE_CALENDARS === '1') {
      for (const link of ['https://www.ucmo.edu/calendar', 'https://25livepub.collegenet.com/calendars/ucmo-calendar', 'webcal://25livepub.collegenet.com/calendars/ucmo-calendar.ics']) {
        const f = await c.findFeed(link);
        check(f.feedUrl === 'https://25livepub.collegenet.com/calendars/ucmo-calendar.ics' && f.preview.count > 0, `live: ${link}`);
      }
    }
  } finally {
    await Notification.deleteMany({ user: student._id });
    await CalendarRequest.deleteMany({ domain: { $in: [D1, D2, D3] } });
    await University.deleteMany({ domain: { $in: [D1, D2, D3] } });
    await User.deleteOne({ _id: student._id });
    await mongoose.disconnect();
  }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
