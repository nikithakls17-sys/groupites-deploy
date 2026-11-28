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
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${settings[key] !== false ? 'bg-primary' : 'bg-line'}`}
            >
              <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${settings[key] !== false ? 'translate-x-5' : ''}`} />
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="px-4 pb-3 text-sm text-danger">{error}</p>}
    </div>
  );
}
