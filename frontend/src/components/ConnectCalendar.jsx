import { useEffect, useState } from 'react';
import axios from 'axios';
import { CalendarPlus, Check, Clock, Link2 } from 'lucide-react';
import { ICON } from './icons';
import { authHeaders } from '../utils/auth';

// Find > University when your university has no calendar yet: paste your school's events page
// (or a .ics / RSS link), see what we found, and connect it. On your university's own website it's
// connected straight away; otherwise an admin approves it.
export default function ConnectCalendar({ universityName, onConnected, onUnauthorized }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [preview, setPreview] = useState(null); // { feedUrl, preview: { count, titles }, autoApprove }
  const [mine, setMine] = useState(null); // my latest request
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(''); // 'approved' | 'pending'

  useEffect(() => {
    axios
      .get('/api/campus-events/connect/mine', { headers: authHeaders() })
      .then((res) => setMine(res.data.request))
      .catch((err) => err.response?.status === 401 && onUnauthorized?.());
  }, [onUnauthorized]);

  const fail = (err, fallback) => {
    if (err.response?.status === 401) return onUnauthorized?.();
    setError(err.response?.data?.message || fallback);
  };

  const check = async (e) => {
    e.preventDefault();
    setBusy('check');
    setError('');
    setPreview(null);
    try {
      const res = await axios.post('/api/campus-events/connect/preview', { url }, { headers: authHeaders() });
      setPreview(res.data);
    } catch (err) {
      fail(err, 'Could not check that link.');
    } finally {
      setBusy('');
    }
  };

  const connect = async () => {
    setBusy('connect');
    setError('');
    try {
      const res = await axios.post('/api/campus-events/connect', { url }, { headers: authHeaders() });
      setDone(res.data.status);
      setMine(res.data.request);
      if (res.data.status === 'approved') setTimeout(() => onConnected?.(), 4000); // give the import a moment
    } catch (err) {
      fail(err, 'Could not send it. Please try again.');
    } finally {
      setBusy('');
    }
  };

  const pending = mine?.status === 'pending';
  const name = universityName || 'your university';

  if (done === 'approved') {
    return (
      <div className="mt-6 rounded-2xl bg-surface p-5 ring-1 ring-line" role="status">
        <p className="flex items-center gap-2 font-semibold text-ink">
          <Check {...ICON} className="text-primary" />
          Connected! {name}’s events are being added now.
        </p>
        <p className="mt-1 text-sm text-muted">They’ll show up here in a moment, and on the map.</p>
      </div>
    );
  }
  if (done === 'pending' || pending) {
    return (
      <div className="mt-6 rounded-2xl bg-surface p-5 ring-1 ring-line" role="status">
        <p className="flex items-center gap-2 font-semibold text-ink">
          <Clock {...ICON} className="text-primary" />
          Thanks! An admin will check your calendar link soon.
        </p>
        <p className="mt-1 text-sm text-muted">We’ll tell you in Notifications when it’s connected.</p>
      </div>
    );
  }

  return (
    <div className="mt-6 rounded-2xl bg-surface p-5 ring-1 ring-line">
      <p className="font-semibold text-ink">{name}’s calendar isn’t connected yet. Connect it?</p>
      <p className="mt-1 text-sm text-muted">Paste the link to your university’s events page. We’ll find its calendar feed and show you what’s on it first.</p>
      {mine?.status === 'rejected' && <p className="mt-2 text-sm text-muted">Your last link wasn’t approved. You can try another one.</p>}
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="mt-3 flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover">
          <CalendarPlus {...ICON} size={18} />
          Connect our calendar
        </button>
      ) : (
        <form onSubmit={check} className="mt-3">
          <label htmlFor="calendar-link" className="text-sm font-medium text-ink">
            Events page or calendar link
          </label>
          <div className="mt-1 flex flex-col gap-2 sm:flex-row">
            <input
              id="calendar-link"
              type="url"
              inputMode="url"
              required
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setPreview(null);
              }}
              placeholder="https://events.youruniversity.edu"
              className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <button type="submit" disabled={busy === 'check' || !url.trim()} className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft disabled:opacity-50">
              <Link2 {...ICON} size={16} />
              {busy === 'check' ? 'Looking…' : 'Check link'}
            </button>
          </div>
          {error && <p className="mt-2 text-sm text-danger">{error}</p>}
          {preview && (
            <div className="mt-4 rounded-xl bg-soft p-4">
              <p className="font-semibold text-ink">
                Found {preview.preview.count} upcoming {preview.preview.count === 1 ? 'event' : 'events'}
              </p>
              <ul className="mt-1 list-disc pl-5 text-sm text-ink">
                {preview.preview.titles.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">
                {preview.autoApprove ? 'This is on your university’s own website, so it connects straight away.' : 'This isn’t on your university’s own website, so an admin will check it first.'}
              </p>
              <button type="button" onClick={connect} disabled={busy === 'connect'} className="mt-3 flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50">
                <Check {...ICON} size={16} />
                {busy === 'connect' ? 'Connecting…' : preview.autoApprove ? 'Connect it' : 'Send for approval'}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
