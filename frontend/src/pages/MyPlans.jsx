import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { BellOff, CalendarCheck, GraduationCap, MessageCircle } from 'lucide-react';
import ReminderBell, { timingText } from '../components/ReminderBell';
import { ICON } from '../components/icons';
import { LoadError, Loading } from '../components/PageStates';
import { authHeaders } from '../utils/auth';
import { formatEventDate } from '../utils/time';

// Me > My plans: everything I said I'm going to, soonest first, each with its reminder bell.
// "Turn off all reminders" at the top (I stay going to everything).
export default function MyPlans({ onOpenPost, onOpenUniversity, onUnauthorized }) {
  const [data, setData] = useState(null); // { plans, defaults }
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    axios
      .get('/api/plans', { headers: authHeaders() })
      .then((res) => {
        setData(res.data);
        setError(null);
      })
      .catch((err) => {
        if (err.response?.status === 401) return onUnauthorized?.();
        setError(err);
      });
  }, [onUnauthorized]);

  useEffect(load, [load, attempt]);

  const allOff = data?.defaults?.timing === 'off' && data.plans.every((p) => p.effectiveTiming === 'off');
  const toggleAll = async () => {
    setBusy(true);
    try {
      await axios.put('/api/plans/all-reminders', { off: !allOff }, { headers: authHeaders() });
      load();
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  if (error && !data) return <LoadError error={error} what="your plans" onRetry={() => setAttempt((n) => n + 1)} />;
  if (!data) return <Loading label="Loading your plans…" />;

  return (
    <div className="min-h-screen bg-page px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-ink">My plans</h1>
            <p className="mt-1 text-muted">Everything you’re going to, soonest first.</p>
          </div>
          {data.plans.length > 0 && (
            <button type="button" onClick={toggleAll} disabled={busy} className="flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft disabled:opacity-50">
              <BellOff {...ICON} size={16} />
              {allOff ? 'Turn reminders back on' : 'Turn off all reminders'}
            </button>
          )}
        </div>

        {data.plans.length === 0 && (
          <div className="mt-6 rounded-2xl bg-surface p-5 text-sm ring-1 ring-line">
            <p className="font-medium text-ink">No plans yet</p>
            <p className="mt-1 text-muted">Press “Remind me” on a post you’re part of, or on a campus event in Find › University.</p>
          </div>
        )}

        <ul className="mt-6 space-y-3">
          {data.plans.map((p) => {
            const Icon = p.kind === 'event' ? GraduationCap : MessageCircle;
            const cancelled = p.status === 'cancelled';
            return (
              <li key={p.id} className={`flex flex-wrap items-start gap-3 rounded-2xl bg-surface p-4 ring-1 ring-line ${cancelled ? 'opacity-70' : ''}`}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-soft text-primary">
                  <Icon {...ICON} size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => (p.kind === 'post' ? onOpenPost?.({ id: p.postId }) : onOpenUniversity?.())}
                    className="text-left font-semibold text-ink hover:underline"
                  >
                    {p.title || 'Untitled'}
                  </button>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted">
                    <CalendarCheck {...ICON} size={14} />
                    {p.start ? formatEventDate(p.start, p.timezone || undefined) : 'No time set yet'}
                    {cancelled && <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">Cancelled</span>}
                  </p>
                  {!cancelled && <p className="mt-0.5 text-xs text-muted">Reminder: {timingText(p)}</p>}
                </div>
                {!cancelled && (
                  <ReminderBell
                    plan={p}
                    onChange={(plan) => setData((d) => ({ ...d, plans: d.plans.map((x) => (x.id === plan.id ? plan : x)) }))}
                    onUnauthorized={onUnauthorized}
                  />
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
