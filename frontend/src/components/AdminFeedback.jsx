import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Check, MessageSquareHeart, RotateCcw, Star } from 'lucide-react';
import { ICON } from './icons';
import { authHeaders } from '../utils/auth';

const VIEWS = [
  ['new', 'New'],
  ['done', 'Done'],
  ['all', 'All'],
];

// Admin page > Feedback: everything sent with the Feedback tab, newest first. Mark it done when handled.
export default function AdminFeedback({ onUnauthorized }) {
  const [view, setView] = useState('new');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    axios
      .get('/api/feedback/admin', { params: { status: view }, headers: authHeaders() })
      .then((res) => {
        setData(res.data);
        setError('');
      })
      .catch((err) => {
        if (err.response?.status === 401) return onUnauthorized?.();
        setError(err.response?.data?.message || 'Could not load feedback.');
      });
  }, [view, onUnauthorized]);

  useEffect(load, [load]);

  const mark = async (id, done) => {
    try {
      await axios.patch(`/api/feedback/admin/${id}`, { done }, { headers: authHeaders() });
      load();
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError('Could not update it.');
    }
  };

  const chip = (on) => (on ? 'rounded-full bg-primary px-3 py-1 text-sm font-medium text-on-primary' : 'rounded-full bg-surface px-3 py-1 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft');

  return (
    <section aria-labelledby="admin-feedback" className="mt-10">
      <h2 id="admin-feedback" className="flex items-center gap-2 text-h3 text-ink">
        <MessageSquareHeart {...ICON} />
        Feedback
        {data?.counts?.new > 0 && <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-on-accent">{data.counts.new} new</span>}
      </h2>
      <div role="group" aria-label="Show" className="mt-3 flex gap-2">
        {VIEWS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={chip(view === id)}>
            {label}
          </button>
        ))}
      </div>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      {data && data.feedback.length === 0 && <p className="mt-3 text-sm text-muted">Nothing here.</p>}
      <ul aria-label="Feedback" className="mt-3 space-y-3">
        {(data?.feedback || []).map((f) => (
          <li key={f.id} className={`rounded-2xl bg-surface p-4 ring-1 ring-line ${f.status === 'done' ? 'opacity-70' : ''}`}>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="flex text-primary" aria-label={`${f.rating} out of 5`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} {...ICON} size={14} fill={n <= f.rating ? 'currentColor' : 'none'} />
                ))}
              </span>
              <span>{new Date(f.createdAt).toLocaleString()}</span>
              <span>· {f.from ? `${f.from.name || 'No name'} (${f.from.email})` : 'Logged out visitor'}</span>
              <span>· {f.page || '/'}</span>
            </div>
            {f.doing && (
              <p className="mt-2 text-sm text-ink">
                <span className="font-medium">Doing: </span>
                {f.doing}
              </p>
            )}
            {f.message && <p className="mt-1 whitespace-pre-wrap text-sm text-ink">{f.message}</p>}
            {f.screenshot && (
              <a href={f.screenshot} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block">
                <img src={f.screenshot} alt="Screenshot sent with the feedback" className="h-24 rounded-lg object-cover ring-1 ring-line" />
              </a>
            )}
            <p className="mt-2 break-all text-xs text-muted">
              {f.device?.screen} screen · {f.device?.viewport} window · {f.device?.touch ? 'touch' : 'mouse'} · {f.device?.mode || 'light'} · {f.device?.language} · {f.device?.userAgent}
            </p>
            <div className="mt-2">
              {f.status === 'new' ? (
                <button type="button" onClick={() => mark(f.id, true)} className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft">
                  <Check {...ICON} size={16} />
                  Mark done
                </button>
              ) : (
                <button type="button" onClick={() => mark(f.id, false)} className="flex items-center gap-1 text-sm text-muted hover:underline">
                  <RotateCcw {...ICON} size={14} />
                  Done by {f.doneBy}. Reopen
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
