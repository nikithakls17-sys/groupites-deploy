import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Check, Download, MessageSquareHeart, RotateCcw, Star } from 'lucide-react';
import SURVEY from '../../../shared/survey.json';
import { ICON } from './icons';
import { authHeaders } from '../utils/auth';

const VIEWS = [
  ['new', 'New'],
  ['done', 'Done'],
  ['all', 'All'],
];

// Survey results: the average of each slider, and how many picked each answer (one bar chart per
// question, every bar labelled with its count). Single series, so no legend: the title names it.
function SurveySummary({ summary, onCsv, csvBusy }) {
  if (!summary) return null;
  const labelOf = Object.fromEntries(SURVEY.choices.map((q) => [q.id, Object.fromEntries(q.options.map((o) => [o.id, o.label]))]));
  return (
    <div className="mt-4 rounded-2xl bg-surface p-4 ring-1 ring-line sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          <span className="text-2xl font-bold text-ink">{summary.total}</span> survey {summary.total === 1 ? 'response' : 'responses'}
        </p>
        <button type="button" onClick={onCsv} disabled={csvBusy} className="flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft disabled:opacity-50">
          <Download {...ICON} size={16} />
          {csvBusy ? 'Preparing…' : 'Download CSV'}
        </button>
      </div>

      <h3 className="mt-5 text-sm font-semibold text-ink">Average (1 to 10)</h3>
      <dl className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {SURVEY.sliders.map((sl) => (
          <div key={sl.id} className="rounded-xl bg-page p-3 ring-1 ring-line">
            <dt className="text-xs text-muted">{sl.label}</dt>
            <dd className="mt-1 text-2xl font-bold text-ink">{summary.averages[sl.id] ?? '–'}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {SURVEY.choices.map((q) => {
          const counts = summary.counts[q.id] || {};
          const max = Math.max(1, ...Object.values(counts));
          const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]);
          return (
            <figure key={q.id} className="min-w-0">
              <figcaption className="text-sm font-semibold text-ink">{q.label}</figcaption>
              <ul className="mt-2 space-y-1.5">
                {rows.map(([id, n]) => (
                  <li key={id} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_2rem] items-center gap-2 text-sm" title={`${labelOf[q.id][id]}: ${n}`}>
                    <span className="truncate text-muted">{labelOf[q.id][id]}</span>
                    <span className="h-3 rounded-full bg-page" aria-hidden="true">
                      <span className="block h-3 rounded-full bg-primary" style={{ width: `${(n / max) * 100}%`, minWidth: n ? 6 : 0 }} />
                    </span>
                    <span className="text-right font-medium text-ink">{n}</span>
                  </li>
                ))}
              </ul>
            </figure>
          );
        })}
      </div>
    </div>
  );
}

// One response's survey answers
function Answers({ f }) {
  const scores = f.scores || {};
  const choices = f.choices || {};
  if (!Object.keys(scores).length) return null;
  const labelOf = Object.fromEntries(SURVEY.choices.map((q) => [q.id, Object.fromEntries(q.options.map((o) => [o.id, o.label]))]));
  return (
    <div className="mt-2 space-y-1 text-sm text-ink">
      <p className="flex flex-wrap gap-x-3 gap-y-1">
        {SURVEY.sliders.map((sl) => (
          <span key={sl.id}>
            <span className="text-muted">{sl.id === 'ease' ? 'Easy' : sl.id === 'look' ? 'Look' : sl.id === 'again' ? 'Use again' : 'Useful at uni'}:</span> <b>{scores[sl.id]}</b>
          </span>
        ))}
      </p>
      {SURVEY.choices.map((q) =>
        choices[q.id]?.length ? (
          <p key={q.id}>
            <span className="text-muted">{q.label} </span>
            {choices[q.id].map((id) => labelOf[q.id][id] || id).join(', ')}
          </p>
        ) : null
      )}
    </div>
  );
}

// Admin page > Feedback: survey results (averages, charts, CSV) and every response, newest first.
// Mark a response done when handled.
export default function AdminFeedback({ onUnauthorized }) {
  const [view, setView] = useState('new');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState(null);
  const [csvBusy, setCsvBusy] = useState(false);

  useEffect(() => {
    axios
      .get('/api/feedback/admin/summary', { headers: authHeaders() })
      .then((res) => setSummary(res.data))
      .catch((err) => err.response?.status === 401 && onUnauthorized?.());
  }, [onUnauthorized, data]);

  // The CSV needs the login, so it's fetched and then saved as a file
  const downloadCsv = async () => {
    setCsvBusy(true);
    try {
      const res = await axios.get('/api/feedback/admin/csv', { headers: authHeaders(), responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `groupites-feedback-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError('Could not download the CSV.');
    } finally {
      setCsvBusy(false);
    }
  };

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
      <SurveySummary summary={summary} onCsv={downloadCsv} csvBusy={csvBusy} />
      <h3 className="mt-6 text-sm font-semibold text-ink">Responses</h3>
      <div role="group" aria-label="Show" className="mt-2 flex flex-wrap gap-2">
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
              {f.rating ? (
                <span className="flex text-primary" aria-label={`${f.rating} out of 5`}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} {...ICON} size={14} fill={n <= f.rating ? 'currentColor' : 'none'} />
                  ))}
                </span>
              ) : (
                <span className="rounded-full bg-soft px-2 py-0.5 font-semibold text-on-soft">Survey</span>
              )}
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
            <Answers f={f} />
            {f.message && (
              <p className="mt-1 whitespace-pre-wrap text-sm text-ink">
                <span className="font-medium">Anything else: </span>
                {f.message}
              </p>
            )}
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
