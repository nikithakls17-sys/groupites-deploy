// Campus event times and the "Go together" draft post.
// Times are shown in the university's own time zone (event.timezone, e.g. "America/Chicago") with a
// label like "6:00 PM CST", so they're right wherever the viewer's device is. Without a time zone
// they fall back to the device's.

const opts = (event, more) => (event?.timezone ? { ...more, timeZone: event.timezone } : more);

// "6pm", "7:30pm" in the event's time zone
const clock = (d, event) =>
  d
    .toLocaleTimeString('en-US', opts(event, { hour: 'numeric', minute: '2-digit' }))
    .replace(':00', '')
    .replace(/\s?([AP])M/, (_, x) => `${x.toLowerCase()}m`);

// "CST", "CDT", "IST" (only when we know the event's time zone)
export function zoneLabel(event, at = event?.start) {
  if (!event?.timezone || !at) return '';
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: event.timezone, timeZoneName: 'short' })
      .formatToParts(new Date(at))
      .find((p) => p.type === 'timeZoneName');
    return part?.value || '';
  } catch {
    return '';
  }
}

// The calendar day of a moment, in the event's time zone ("2026-12-01")
const dayKey = (d, event) => d.toLocaleDateString('en-CA', opts(event, { year: 'numeric', month: '2-digit', day: '2-digit' }));

// "today at 6pm CST", "tomorrow at 7:30pm CST", "on Friday at 12pm CST", "on Friday, Dec 4"
export function whenText(event, now = new Date()) {
  const d = new Date(event.start);
  const today = dayKey(now, event);
  const tomorrow = dayKey(new Date(now.getTime() + 86400000), event);
  const key = dayKey(d, event);
  const day =
    key === today
      ? 'today'
      : key === tomorrow
        ? 'tomorrow'
        : d.getTime() - now.getTime() < 6 * 86400000
          ? `on ${d.toLocaleDateString('en-US', opts(event, { weekday: 'long' }))}`
          : `on ${d.toLocaleDateString('en-US', opts(event, { weekday: 'long', month: 'short', day: 'numeric' }))}`;
  if (event.allDay) return day;
  const zone = zoneLabel(event);
  return `${day} at ${clock(d, event)}${zone ? ` ${zone}` : ''}`;
}

export function draftFromEvent(event, now = new Date()) {
  const future = new Date(event.start) > now;
  return {
    category: event.cards?.[0] || '',
    mode: 'in-person',
    text: `Going to ${event.title} ${whenText(event, now)}, anyone want to come?${event.location ? `\nWhere: ${event.location}` : ''}${event.link ? `\nDetails: ${event.link}` : ''}`,
    eventDate: future && !event.allDay ? event.start : null,
    // "Go together": the post is tagged with this event (shown on the post, listed under University)
    campusEvent: { id: event.id, title: event.title, start: event.start, allDay: Boolean(event.allDay), location: event.location || '', timezone: event.timezone || '' },
  };
}

// "Fri, Nov 27 · 12:00 – 1:00 PM CST" (or "Fri, Nov 27 · All day")
export function eventTime(event) {
  const s = new Date(event.start);
  const date = s.toLocaleDateString('en-US', opts(event, { weekday: 'short', month: 'short', day: 'numeric' }));
  if (event.allDay) return `${date} · All day`;
  const t = (d) => d.toLocaleTimeString('en-US', opts(event, { hour: 'numeric', minute: '2-digit' }));
  const zone = zoneLabel(event);
  return `${date} · ${t(s)}${event.end ? ` – ${t(new Date(event.end))}` : ''}${zone ? ` ${zone}` : ''}`;
}
