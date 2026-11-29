import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Check, Clock, HelpCircle, Link2, Loader2, Send, Sparkles } from 'lucide-react';
import { ICON } from './icons';
import { authHeaders } from '../utils/auth';

// Connecting a university's calendar, as effortless as we can make it:
//   1. We look for it ourselves (common pages, 25Live / Trumba / Localist / LiveWhale / Engage)
//      and show progress, not a form. Found on the university's own systems: connected for everyone.
//   2. Only if that fails: "Paste your university's events page and we'll do the rest."
//   3. Nothing works: "Ask us to connect my school".
export default function ConnectCalendar({ universityName, onConnected, onUnauthorized }) {
  const [status, setStatus] = useState(null); // GET /connect/status
  const [url, setUrl] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(null); // { status: 'approved' | 'pending', message }
  const [tips, setTips] = useState(false);
  const started = useRef(false);
  const name = status?.university?.name || universityName || 'your university';

  const fail = useCallback(
    (err, fallback) => {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || fallback);
    },
    [onUnauthorized]
  );

  const load = useCallback(
    () =>
      axios
        .get('/api/campus-events/connect/status', { headers: authHeaders() })
        .then((res) => {
          setStatus(res.data);
          return res.data;
        })
        .catch((err) => fail(err, 'Could not check your university.')),
    [fail]
  );

  // First visit: start looking by ourselves; then follow the progress
  useEffect(() => {
    let timer;
    const tick = async () => {
      const s = await load();
      if (!s) return;
      if (s.connected) return onConnected?.();
      if (!s.discovery.status && !started.current) {
        started.current = true;
        await axios.post('/api/campus-events/connect/discover', null, { headers: authHeaders() }).catch(() => {});
        timer = setTimeout(tick, 1200);
        return;
      }
      if (s.discovery.status === 'searching') timer = setTimeout(tick, 2000);
      if (s.discovery.status === 'found') {
        setDone({ status: 'approved', message: 'We found your campus calendar!' });
        timer = setTimeout(() => onConnected?.(), 3500);
      }
    };
    tick();
    return () => clearTimeout(timer);
  }, [load, onConnected]);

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
      setDone({ status: res.data.status, message: res.data.message });
      if (res.data.status === 'approved') setTimeout(() => onConnected?.(), 4000);
    } catch (err) {
      fail(err, 'Could not connect it. Please try again.');
    } finally {
      setBusy('');
    }
  };

  const ask = async () => {
    setBusy('ask');
    setError('');
    try {
      await axios.post('/api/campus-events/connect/ask', { url }, { headers: authHeaders() });
      setDone({ status: 'asked' });
    } catch (err) {
      fail(err, 'Could not send it. Please try again.');
    } finally {
      setBusy('');
    }
  };

  const card = 'mt-4 rounded-2xl bg-surface p-5 ring-1 ring-line';

  if (done?.status === 'approved') {
    return (
      <div className={card} role="status">
        <p className="flex items-center gap-2 font-semibold text-ink">
          <Sparkles {...ICON} className="text-primary" />
          {done.message || `You connected ${name}'s calendar for every student there.`}
        </p>
        <p className="mt-1 text-sm text-muted">{done.message?.startsWith('You connected') ? 'Thank you! ' : ''}The events are being added now and show up here and on the map in a moment.</p>
      </div>
    );
  }
  const pending = done?.status === 'pending' || done?.status === 'asked' || status?.discovery?.status === 'pending' || status?.request?.status === 'pending';
  if (pending) {
    return (
      <div className={card} role="status">
        <p className="flex items-center gap-2 font-semibold text-ink">
          <Clock {...ICON} className="text-primary" />
          {done?.status === 'asked' || status?.request?.source === 'ask' ? `Thanks! We’ll connect ${name}’s calendar for you.` : `We found a calendar for ${name}. An admin is checking it.`}
        </p>
        <p className="mt-1 text-sm text-muted">We’ll tell you in Notifications when it’s connected.</p>
      </div>
    );
  }
  if (!status || status.discovery.status === 'searching' || (!status.discovery.status && !status.connected)) {
    return (
      <div className={card} role="status" aria-live="polite">
        <p className="flex items-center gap-2 font-semibold text-ink">
          <Loader2 {...ICON} className="animate-spin text-primary motion-reduce:animate-none" />
          Looking for {name}’s calendar…
        </p>
        <p className="mt-1 truncate text-sm text-muted">{status?.discovery?.step ? `Checking ${status.discovery.step.replace(/^https?:\/\//, '')}` : 'Checking your university’s website'}</p>
      </div>
    );
  }

  // We couldn't find it by ourselves: paste a link (or ask us)
  return (
    <div className={card}>
      <p className="font-semibold text-ink">We couldn’t find {name}’s calendar by ourselves.</p>
      <form onSubmit={check} className="mt-3">
        <label htmlFor="calendar-link" className="text-sm text-ink">
          Paste your university’s events page and we’ll do the rest.
        </label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input
            id="calendar-link"
            inputMode="url"
            required
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setPreview(null);
            }}
            placeholder="events.youruniversity.edu"
            className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <button type="submit" disabled={busy === 'check' || !url.trim()} className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50">
            <Link2 {...ICON} size={16} />
            {busy === 'check' ? 'Looking…' : 'Find it'}
          </button>
        </div>
        <button type="button" onClick={() => setTips((v) => !v)} aria-expanded={tips} className="mt-2 flex items-center gap-1 text-xs font-medium text-link hover:underline">
          <HelpCircle {...ICON} size={13} />
          Can’t find it?
        </button>
        {tips && (
          <p className="mt-1 text-xs text-muted">
            Search “{name} events calendar”. Any page that lists events works, and so does a “Subscribe”, “Add to calendar”, iCal or webcal link.
          </p>
        )}
      </form>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      {preview && (
        <div className="mt-4 rounded-xl bg-soft p-4">
          <p className="font-semibold text-ink">
            Found {preview.preview.count} {preview.preview.count === 1 ? 'event' : 'events'}
          </p>
          <ul className="mt-1 list-disc pl-5 text-sm text-ink">
            {preview.preview.titles.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <button type="button" onClick={connect} disabled={busy === 'connect'} className="mt-3 flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50">
            <Check {...ICON} size={16} />
            {busy === 'connect' ? 'Connecting…' : preview.autoApprove ? 'Connect it' : 'Send it to us to check'}
          </button>
        </div>
      )}
      <div className="mt-4 border-t border-line pt-3">
        <button type="button" onClick={ask} disabled={busy === 'ask'} className="flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft disabled:opacity-50">
          <Send {...ICON} size={15} />
          Ask us to connect my school
        </button>
      </div>
    </div>
  );
}
