// "just now", "5m ago", "3h ago", "2d ago"
export function timeAgo(date) {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const units = [
    ['d', 86400],
    ['h', 3600],
    ['m', 60],
  ];
  const [label, size] = units.find(([, s]) => seconds >= s);
  return `${Math.floor(seconds / size)}${label} ago`;
}

// A post's "When", e.g. "Sat, Dec 6, 7:00 PM" (the year only when it isn't this year)
// "Fri, Dec 4, 6:00 PM CST": in the event's own time zone when we know it (campus events),
// otherwise the device's, always with the time zone's short name so nobody is caught out
export function formatEventDate(date, timezone) {
  const d = new Date(date);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const options = {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  };
  try {
    return d.toLocaleString('en-US', timezone ? { ...options, timeZone: timezone } : options);
  } catch {
    return d.toLocaleString('en-US', options); // an unknown time zone: the device's
  }
}

// Date <-> the value of an <input type="datetime-local"> ("2026-12-06T19:00", local time)
const pad = (n) => String(n).padStart(2, '0');
export function toLocalInput(date) {
  if (!date) return '';
  const d = new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const fromLocalInput = (value) => (value ? new Date(value).toISOString() : '');

// Start / end of a picked local day ("2026-12-06" from <input type="date">) as ISO strings
export const startOfDay = (day) => (day ? new Date(`${day}T00:00:00`).toISOString() : '');
export const endOfDay = (day) => (day ? new Date(`${day}T23:59:59.999`).toISOString() : '');
