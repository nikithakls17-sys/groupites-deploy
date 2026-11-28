// Reading university event calendars: iCalendar (.ics) and RSS feeds, e.g. UCM's public 25Live /
// Trumba calendar. Only reads published feed files; nothing is scraped from web pages.
// Every event comes out as { uid, title, description, start, end, allDay, location, link }.

const FETCH_TIMEOUT_MS = 20000;
const MAX_FEED_BYTES = 5 * 1024 * 1024;

// --- Small text helpers ---
const decodeEntities = (s) =>
  String(s || '')
    .replace(/&#(\d+);?/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);?/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;?/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");

// HTML descriptions -> plain text with line breaks
const htmlToText = (html) =>
  decodeEntities(
    String(html || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();

// --- Time zones: "20261127T120000" in America/Chicago -> a real Date ---
function offsetMinutes(date, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return (asUtc - date.getTime()) / 60000;
}

function zonedTime(y, mo, d, h, mi, s, timeZone) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  if (!timeZone) return new Date(guess);
  try {
    const first = guess - offsetMinutes(new Date(guess), timeZone) * 60000;
    return new Date(guess - offsetMinutes(new Date(first), timeZone) * 60000); // again, for DST edges
  } catch {
    return new Date(guess); // unknown time zone: treat as UTC
  }
}

// An iCal date value. -> { date, allDay } or null
function icalDate(value, params, defaultZone) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(String(value || '').trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (!h) return { date: zonedTime(+y, +mo, +d, 0, 0, 0, params.TZID || defaultZone), allDay: true };
  if (z) return { date: new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s)), allDay: false };
  return { date: zonedTime(+y, +mo, +d, +h, +mi, +s, params.TZID || defaultZone), allDay: false };
}

const unescapeIcal = (s) => String(s || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

// "KEY;A=1;B="x":value" -> { name, params, value }
function parseLine(line) {
  let i = 0;
  let quoted = false;
  for (; i < line.length; i += 1) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ':' && !quoted) break;
  }
  const head = line.slice(0, i);
  const value = line.slice(i + 1);
  const [name, ...rest] = head.split(';');
  const params = {};
  rest.forEach((p) => {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  });
  return { name: name.toUpperCase(), params, value };
}

// iCalendar text -> events. Recurring events (RRULE) are taken as their first date only.
function parseIcal(text) {
  const lines = String(text || '')
    .replace(/\r\n[ \t]/g, '')
    .replace(/\n[ \t]/g, '')
    .split(/\r?\n/);
  const zone = /X-WR-TIMEZONE:([^\r\n]+)/.exec(text)?.[1]?.trim();
  const events = [];
  let ev = null;
  let depth = 0; // inside VALARM etc.
  for (const raw of lines) {
    if (!raw) continue;
    const { name, params, value } = parseLine(raw);
    if (name === 'BEGIN' && value.toUpperCase() === 'VEVENT') {
      ev = {};
      depth = 0;
      continue;
    }
    if (!ev) continue;
    if (name === 'BEGIN') depth += 1;
    else if (name === 'END' && value.toUpperCase() === 'VEVENT') {
      if (ev.uid && ev.title && ev.start) events.push({ allDay: false, end: null, location: '', link: '', description: '', ...ev });
      ev = null;
    } else if (name === 'END') depth -= 1;
    else if (depth === 0) {
      if (name === 'UID') ev.uid = value.trim();
      else if (name === 'SUMMARY') ev.title = htmlToText(unescapeIcal(value));
      else if (name === 'DESCRIPTION') ev.description = htmlToText(unescapeIcal(value)).slice(0, 2000);
      else if (name === 'LOCATION') ev.location = htmlToText(unescapeIcal(value)).slice(0, 200);
      else if (name === 'URL' || name === 'X-TRUMBA-LINK') ev.link = ev.link || unescapeIcal(value).trim();
      else if (name === 'DTSTART') {
        const d = icalDate(value, params, zone);
        if (d) {
          ev.start = d.date;
          ev.allDay = d.allDay;
        }
      } else if (name === 'DTEND') ev.end = icalDate(value, params, zone)?.date || null;
    }
  }
  return events;
}

// RSS 2.0 text -> events. RSS has no event time field, so pubDate (or a date in the title) is used.
function parseRss(text) {
  const items = String(text || '').match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const tag = (item, name) => {
    const m = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i').exec(item);
    return m ? m[1].replace(/^<!\[CDATA\[|\]\]>$/g, '').trim() : '';
  };
  return items
    .map((item) => {
      const link = decodeEntities(tag(item, 'link'));
      const start = new Date(tag(item, 'pubDate') || tag(item, 'dc:date'));
      return {
        uid: decodeEntities(tag(item, 'guid')) || link,
        title: htmlToText(tag(item, 'title')),
        description: htmlToText(tag(item, 'description')).slice(0, 2000),
        start: Number.isNaN(start.getTime()) ? null : start,
        end: null,
        allDay: false,
        location: '',
        link,
      };
    })
    .filter((e) => e.uid && e.title && e.start);
}

// Downloads a feed. -> its text (throws on failure, too big, or not a feed)
async function fetchFeed(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Groupites calendar import', Accept: 'text/calendar, application/rss+xml, text/xml, */*' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`The feed answered ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_FEED_BYTES) throw new Error('The feed is too big');
  return text;
}

const parseFeed = (text, type) => (type === 'rss' ? parseRss(text) : parseIcal(text));

// ical or rss, from the URL or the text
const guessType = (url, text = '') => (/BEGIN:VCALENDAR/.test(text) || /\.ics(\?|$)/i.test(url) ? 'ical' : 'rss');

module.exports = { parseIcal, parseRss, parseFeed, fetchFeed, guessType, htmlToText, zonedTime };
