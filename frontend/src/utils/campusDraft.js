// "Find people to go with": a draft Groupites post for a campus event, opened in the normal post form.
//   "Going to Zumba Class on Friday at 12pm, anyone want to come?"
const clock = (d) => {
  const h = d.getHours();
  const m = d.getMinutes();
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`;
};

export function whenText(event, now = new Date()) {
  const d = new Date(event.start);
  const day =
    d.toDateString() === now.toDateString()
      ? 'today'
      : d.toDateString() === new Date(now.getTime() + 86400000).toDateString()
        ? 'tomorrow'
        : d.getTime() - now.getTime() < 6 * 86400000
          ? `on ${d.toLocaleDateString('en-US', { weekday: 'long' })}`
          : `on ${d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}`;
  return event.allDay ? day : `${day} at ${clock(d)}`;
}

export function draftFromEvent(event, now = new Date()) {
  const future = new Date(event.start) > now;
  return {
    category: event.cards?.[0] || '',
    mode: 'in-person',
    text: `Going to ${event.title} ${whenText(event, now)}, anyone want to come?${event.location ? `\nWhere: ${event.location}` : ''}${event.link ? `\nDetails: ${event.link}` : ''}`,
    eventDate: future && !event.allDay ? event.start : null,
    // "Go together": the post is tagged with this event (shown on the post, listed under University)
    campusEvent: { id: event.id, title: event.title, start: event.start, allDay: Boolean(event.allDay), location: event.location || '' },
  };
}

// "Fri, Nov 27 · 12:00 – 1:00 PM" (or "Fri, Nov 27 · All day")
export function eventTime(event) {
  const s = new Date(event.start);
  const date = s.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  if (event.allDay) return `${date} · All day`;
  const t = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `${date} · ${t(s)}${event.end ? ` – ${t(new Date(event.end))}` : ''}`;
}
