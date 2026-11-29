// Students connect their own university's calendar: finding the feed on an events page (or a direct
// .ics / RSS link), the preview, approval (automatic on the university's own website, otherwise an
// admin), limits, and campus times in the university's time zone. Uses a small local web server
// with scripts/fixtures/sample-calendar.ics, never real university sites. Backend must be running:
//   node scripts/test-calendar-connect.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const University = require('../models/University');
const CampusEvent = require('../models/CampusEvent');
const CalendarRequest = require('../models/CalendarRequest');
const Notification = require('../models/Notification');
const connect = require('../utils/calendarConnect');

const API = process.env.API || 'http://localhost:5000';
const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
const DAY = 24 * 3600e3;
const DOMAIN = `conn-test-${Date.now()}.edu`;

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

// The sample calendar with {{DAY+n}} filled in as dates in Chicago
function sampleIcs(now = new Date()) {
  const raw = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample-calendar.ics'), 'utf8');
  return raw.replace(/\{\{DAY([+-]\d+)\}\}/g, (_, n) => {
    const d = new Date(now.getTime() + Number(n) * DAY);
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
    return `${p.year}${p.month}${p.day}`;
  });
}

(async () => {
  // A tiny "university website": an events page that links to its feed, a page with no feed
  const ics = sampleIcs();
  const server = http.createServer((req, res) => {
    if (req.url === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end('<html><head><title>Events</title></head><body><h1>Events</h1><a href="/about">About</a> <a class="btn" href="/calendar/feed.ics">Subscribe</a></body></html>');
    }
    if (req.url === '/calendar/feed.ics') {
      res.writeHead(200, { 'Content-Type': 'text/calendar' });
      return res.end(ics);
    }
    if (req.url === '/old') {
      res.writeHead(302, { Location: '/events' });
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end('<html><body><p>Nothing to subscribe to here.</p></body></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  await mongoose.connect(process.env.MONGO_URI);
  const [a, b, admin] = await Promise.all(['user5@seed.test', 'user6@seed.test', 'user13@seed.test'].map((email) => User.findOne({ email }).lean()));
  const saved = [a, b].map((u) => ({ _id: u._id, verified: u.verified, universityDomain: u.universityDomain || '', university: u.university || '' }));
  const tokenOf = (u) => jwt.sign({ id: u._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const adminUser = await User.create({ email: `admin-conn-${Date.now()}@example.com`, password: 'x', name: 'Calendar Admin', role: 'admin' });
  try {
    // --- Finding the feed (no network: a fake fetcher) ---
    const html = '<link rel="alternate" type="application/rss+xml" href="/news.rss"><a href="webcal://events.ku.edu/cal.ics">Add to calendar</a><a href="/about">About</a>';
    const links = connect.feedLinksIn(html, 'https://events.ku.edu/page');
    check(links[0] === 'https://events.ku.edu/cal.ics' && links.includes('https://events.ku.edu/news.rss') && !links.some((l) => /about/.test(l)), 'feed links on a page are found (.ics / webcal first, RSS too), other links ignored');
    check(connect.hostMatches('https://events.ku.edu/cal.ics', 'ku.edu') && connect.hostMatches('https://ku.edu/x', 'ku.edu') && !connect.hostMatches('https://25livepub.collegenet.com/x', 'ku.edu') && !connect.hostMatches('https://notku.edu/x', 'ku.edu'), 'the university’s own website is recognised (and look-alikes aren’t)');
    check(connect.timezoneFor({ feedZone: 'America/Denver' }) === 'America/Denver' && connect.timezoneFor({ state: 'Kansas', countryCode: 'us' }) === 'America/Chicago' && connect.timezoneFor({ countryCode: 'in' }) === 'Asia/Kolkata', 'time zone: from the feed, else the US state or the country');
    const place = await connect.lookupPlace('Somewhere', { fetcher: async () => ({ ok: true, json: async () => [{ lat: '38.95', lon: '-95.25', address: { state: 'Kansas', country_code: 'us' } }] }) });
    check(place?.lat === 38.95 && place.state === 'Kansas', 'the campus location is looked up (OpenStreetMap)');
    if (process.env.RENDER || process.env.NODE_ENV === 'production') check(Boolean(await connect.urlProblem('http://127.0.0.1/x')), 'live: private addresses are refused');
    else check((await connect.urlProblem('ftp://x.edu/a')) !== '', 'only http(s) links are fetched');

    // --- A student whose university has no calendar ---
    await User.updateOne({ _id: a._id }, { verified: true, universityDomain: DOMAIN, university: 'Connect Test University' });
    const ta = tokenOf(a);
    const before = await call('GET', '/api/campus-events?range=month', ta);
    check(before.data.reason === 'no-calendar' && before.data.university?.name === 'Connect Test University', 'Find › University asks them to connect their calendar, naming their university');
    const preview = await call('POST', '/api/campus-events/connect/preview', ta, { url: `${base}/old` });
    check(preview.status === 200 && preview.data.feedUrl === `${base}/calendar/feed.ics`, 'their events page (even behind a redirect) leads to the feed');
    check(preview.data.preview?.count >= 4 && preview.data.preview.titles.length === 3, `the preview shows the upcoming events and the first 3 titles (${preview.data.preview?.count})`);
    check(preview.data.autoApprove === false, 'not on their university’s website: it will need an admin');
    const direct = await call('POST', '/api/campus-events/connect/preview', ta, { url: `${base}/calendar/feed.ics` });
    check(direct.status === 200 && direct.data.feedUrl === `${base}/calendar/feed.ics`, 'a direct .ics link works too');
    const none = await call('POST', '/api/campus-events/connect/preview', ta, { url: `${base}/nothing` });
    check(none.status === 422 && /Subscribe/.test(none.data.message), 'no feed on the page: it says to look for a Subscribe / Add to calendar link');

    const sent = await call('POST', '/api/campus-events/connect', ta, { url: `${base}/events` });
    check(sent.status === 201 && sent.data.status === 'pending', 'sending it makes a pending request');
    check((await call('POST', '/api/campus-events/connect', ta, { url: `${base}/events` })).status === 409, 'one pending request per student');
    check((await call('GET', '/api/campus-events/connect/mine', ta)).data.request?.status === 'pending', 'the student sees it’s waiting');

    // --- Admin approves ---
    const tadmin = tokenOf(adminUser);
    check((await call('GET', '/api/admin/calendars/requests', ta)).status === 403, 'only admins see the requests');
    const pending = (await call('GET', '/api/admin/calendars/requests', tadmin)).data;
    const mine = pending.find((r) => r.domain === DOMAIN);
    check(mine && mine.student === a.name && mine.preview.titles.length === 3, 'admins see it as pending, with the student’s name and the preview');
    const ok = await call('POST', `/api/admin/calendars/requests/${mine.id}/approve`, tadmin);
    check(ok.status === 200 && ok.data.status === 'approved', 'an admin can approve it');
    const uni = await University.findOne({ domain: DOMAIN }).lean();
    check(uni?.calendarFeeds?.[0]?.url === `${base}/calendar/feed.ics`, 'the university gets the feed');
    check(uni?.timezone === 'America/Chicago', `and its time zone (from the feed: ${uni?.timezone})`);
    check(await Notification.exists({ user: a._id, type: 'calendar_connected' }), 'the student is told it’s connected');
    // The import (location lookup, then AI tagging) runs in the background: wait up to 40 s
    let after;
    for (let i = 0; i < 40; i += 1) {
      after = await call('GET', '/api/campus-events?range=month', ta);
      if (after.data.events?.length) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    check(after.data.reason === '' && after.data.events.length >= 4 && after.data.events.every((e) => e.timezone === 'America/Chicago'), `its events are imported, with the time zone (${after.data.events?.length})`);
    check((await call('POST', `/api/admin/calendars/requests/${mine.id}/reject`, tadmin)).status === 409, 'a decided request can’t be decided again');
    const previewed = preview.data.preview.count;
    check(after.data.events.length === previewed, `the preview counts exactly what gets imported (30 days: ${previewed} = ${after.data.events.length})`);

    // --- A university added by an admin by hand also gets its time zone (and location) ---
    const ADMIN_DOMAIN = `admin-added-${Date.now()}.edu`;
    const added = await call('POST', '/api/admin/calendars/feeds', tadmin, { domain: ADMIN_DOMAIN, url: `${base}/calendar/feed.ics`, name: 'Admin Added University' });
    check(added.status === 201, 'an admin adds a feed by hand');
    let located;
    for (let i = 0; i < 30 && !located?.timezone; i += 1) {
      await new Promise((r) => setTimeout(r, 500));
      located = await University.findOne({ domain: ADMIN_DOMAIN }).lean();
    }
    check(located?.timezone === 'America/Chicago', `it gets its time zone too (from its feed: ${located?.timezone})`);
    await University.deleteOne({ domain: ADMIN_DOMAIN });

    // --- Automatic approval on the university's own website ---
    await User.updateOne({ _id: b._id }, { verified: true, universityDomain: '127.0.0.1', university: 'Own Site University' });
    const auto = await call('POST', '/api/campus-events/connect', tokenOf(b), { url: `${base}/events` });
    check(auto.status === 201 && auto.data.status === 'approved', 'a feed on the university’s own website is approved straight away');

    // --- Limit: 5 a day per university ---
    const busyDomain = `busy-${Date.now()}.edu`;
    await CalendarRequest.insertMany([1, 2, 3, 4, 5].map(() => ({ user: new mongoose.Types.ObjectId(), domain: busyDomain, pageUrl: 'x', feedUrl: 'y', status: 'rejected' })));
    await User.updateOne({ _id: b._id }, { universityDomain: busyDomain });
    check((await call('POST', '/api/campus-events/connect', tokenOf(b), { url: `${base}/events` })).status === 429, 'at most 5 requests a day per university');

    // --- UCM times in Chicago time, with a label ---
    const ucm = await University.findOne({ domain: 'ucmo.edu' }).lean();
    check(ucm?.timezone === 'America/Chicago', 'UCM’s time zone is America/Chicago');
    const tmp = path.join(os.tmpdir(), `campusDraft-${Date.now()}.mjs`);
    fs.writeFileSync(tmp, read('utils/campusDraft.js'));
    const { eventTime, whenText } = await import(pathToFileURL(tmp).href);
    fs.unlinkSync(tmp);
    const sixPm = { start: '2026-12-04T00:00:00.000Z', end: '2026-12-04T01:30:00.000Z', timezone: 'America/Chicago', allDay: false };
    check(/6:00 PM – 7:30 PM CST$/.test(eventTime(sixPm)) && /Thu, Dec 3/.test(eventTime(sixPm)), `campus times show in the university’s time zone with a label (${eventTime(sixPm)})`);
    check(/at 6pm CST$/.test(whenText(sixPm, new Date('2026-11-30T12:00:00Z'))), 'the Go together draft says the time the same way');
    check(/ConnectCalendar/.test(read('pages/University.jsx')) && /Paste your university’s events page/.test(read('components/ConnectCalendar.jsx')), 'Find › University offers to connect the calendar');
    check(/Pending requests from students/.test(read('components/AdminCalendars.jsx')) && /Approve/.test(read('components/AdminCalendars.jsx')), 'Admin › University calendars lists pending requests with Approve / Reject');
  } finally {
    server.close();
    for (const s of saved) await User.updateOne({ _id: s._id }, { verified: s.verified, universityDomain: s.universityDomain, university: s.university });
    await User.deleteOne({ _id: adminUser._id });
    await CalendarRequest.deleteMany({ $or: [{ user: { $in: [a._id, b._id] } }, { domain: /^busy-/ }] });
    await Notification.deleteMany({ user: { $in: [a._id, b._id] }, type: 'calendar_connected' });
    await CampusEvent.deleteMany({ domain: { $in: [DOMAIN, '127.0.0.1'] } });
    await University.deleteMany({ domain: { $in: [DOMAIN, '127.0.0.1'] } });
    await mongoose.disconnect();
  }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((err) => {
  console.error('FAIL test crashed:', err.message);
  process.exit(1);
});
