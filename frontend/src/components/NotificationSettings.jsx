import { useEffect, useState } from 'react';
import axios from 'axios';
import { authHeaders } from '../utils/auth';

// Settings > Notifications: each kind on or off. The server respects it (a switched-off kind is
// never stored or counted), so it works on every device.
const KINDS = [
  ['message', 'Messages', 'New direct messages'],
  ['connection_request', 'Connection requests', 'Someone wants to connect'],
  ['connection_accepted', 'Accepted requests', 'Someone accepted your request'],
  ['interested', 'Interested in your post', 'Someone pressed Interested on your post'],
  ['connection_post', 'Posts from connections', 'A connection posted something new'],
  ['post_fits_skills', 'Posts that fit your skills', 'New posts near you that match your skills (at most 5 a day)'],
  ['campus_event', 'Campus events for you', 'New events at your university that match your skills (at most 3 a day)'],
];

export default function NotificationSettings({ onUnauthorized }) {
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    axios
      .get('/api/notifications/settings', { headers: authHeaders() })
      .then((res) => setSettings(res.data))
      .catch((err) => {
        if (err.response?.status === 401) return onUnauthorized?.();
        setError('Could not load your notification settings.');
      });
  }, [onUnauthorized]);

  const toggle = async (key) => {
    const next = !settings[key];
    setSettings((s) => ({ ...s, [key]: next })); // show it straight away, undo if it fails
    setError('');
    try {
      const res = await axios.put('/api/notifications/settings', { [key]: next }, { headers: authHeaders() });
      setSettings(res.data);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setSettings((s) => ({ ...s, [key]: !next }));
      setError('Could not save. Please try again.');
    }
  };

  if (!settings) return error ? <p className="text-sm text-danger">{error}</p> : <p className="text-sm text-muted">Loading…</p>;
  return (
    <div className="rounded-2xl bg-surface ring-1 ring-line">
      <ul className="divide-y divide-line">
        {KINDS.map(([key, label, hint]) => (
          <li key={key} className="flex items-center justify-between gap-4 px-4 py-3">
            <span className="min-w-0">
              <span className="block font-medium text-ink">{label}</span>
              <span className="block text-sm text-muted">{hint}</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={settings[key] !== false}
              aria-label={label}
              onClick={() => toggle(key)}
              className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${settings[key] !== false ? 'bg-primary' : 'bg-line'}`}
            >
              <span className={`absolute left-1 top-1 h-6 w-6 rounded-full bg-white shadow transition-transform ${settings[key] !== false ? 'translate-x-6' : ''}`} />
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="px-4 pb-3 text-sm text-danger">{error}</p>}
      <ReminderSettings onUnauthorized={onUnauthorized} />
    </div>
  );
}

// Reminders for My plans: when, and whether to also get them by email (off by default)
const TIMINGS = [
  ['both', 'Morning of (8 AM) and 1 hour before'],
  ['morning', 'Morning of only'],
  ['hour', '1 hour before only'],
  ['off', 'Off'],
];
function ReminderSettings({ onUnauthorized }) {
  const [value, setValue] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    axios
      .get('/api/plans/settings', { headers: authHeaders() })
      .then((res) => setValue(res.data))
      .catch((err) => err.response?.status === 401 && onUnauthorized?.());
  }, [onUnauthorized]);
  const save = async (change) => {
    setError('');
    const before = value;
    setValue({ ...value, ...change });
    try {
      const res = await axios.put('/api/plans/settings', change, { headers: authHeaders() });
      setValue(res.data);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setValue(before);
      setError('Could not save. Please try again.');
    }
  };
  if (!value) return null;
  return (
    <div className="border-t border-line px-4 py-4">
      <p className="font-medium text-ink">Reminders for My plans</p>
      <p className="text-sm text-muted">For posts and campus events you said you’re going to. Each one has its own bell too.</p>
      <div role="radiogroup" aria-label="When to remind me" className="mt-3 grid gap-2 sm:grid-cols-2">
        {TIMINGS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={value.timing === id}
            onClick={() => save({ timing: id })}
            className={`min-h-10 rounded-lg px-3 py-2 text-left text-sm ${value.timing === id ? 'bg-primary font-medium text-on-primary' : 'text-ink ring-1 ring-line hover:bg-soft'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between gap-4">
        <span className="min-w-0">
          <span className="block font-medium text-ink">Email me reminders</span>
          <span className="block text-sm text-muted">Off by default. Reminders always show in Notifications.</span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={value.email}
          aria-label="Email me reminders"
          onClick={() => save({ email: !value.email })}
          className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${value.email ? 'bg-primary' : 'bg-line'}`}
        >
          <span className={`absolute left-1 top-1 h-6 w-6 rounded-full bg-white shadow transition-transform ${value.email ? 'translate-x-6' : ''}`} />
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}
