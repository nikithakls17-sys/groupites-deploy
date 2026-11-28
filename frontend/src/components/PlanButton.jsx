import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { CalendarCheck, CalendarPlus } from 'lucide-react';
import { ICON } from './icons';
import ReminderBell from './ReminderBell';
import { authHeaders } from '../utils/auth';

// "Going" / "Remind me" on a post I'm part of (posted or pressed Interested) or a campus event.
// Once going, the bell next to it changes or turns off this one reminder. Posts without a date
// can't be reminded about, so nothing shows there.
export const INTEREST_CHANGED = 'groupites:interest-changed';

export default function PlanButton({ postId, eventId, onUnauthorized, small = false }) {
  const query = postId ? { post: postId } : { event: eventId };
  const key = postId || eventId;
  const [state, setState] = useState(null); // { plan, eligible, hasTime }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    axios
      .get('/api/plans/status', { params: postId ? { post: postId } : { event: eventId }, headers: authHeaders() })
      .then((res) => setState(res.data))
      .catch((err) => err.response?.status === 401 && onUnauthorized?.());
  }, [postId, eventId, onUnauthorized]);

  useEffect(load, [load, key]);
  // Pressing Interested (or leaving) on this page changes whether I can go
  useEffect(() => {
    window.addEventListener(INTEREST_CHANGED, load);
    return () => window.removeEventListener(INTEREST_CHANGED, load);
  }, [load]);

  if (!state || !state.hasTime || (!state.plan && !state.eligible)) return null;

  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      if (state.plan) {
        await axios.delete(`/api/plans/${state.plan.id}`, { headers: authHeaders() });
        setState({ ...state, plan: null });
      } else {
        const res = await axios.post('/api/plans', query, { headers: authHeaders() });
        setState({ ...state, plan: res.data.plan });
      }
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || 'Could not save that');
    } finally {
      setBusy(false);
    }
  };

  const going = Boolean(state.plan);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-pressed={going}
        title={going ? 'You’re going. Press to undo.' : 'Add to My plans and get a reminder'}
        className={`flex min-h-9 items-center gap-1.5 rounded-lg ${small ? 'px-2.5 text-xs' : 'px-3 text-sm'} py-1.5 font-medium disabled:opacity-60 ${going ? 'bg-soft text-ink ring-1 ring-line' : 'text-ink ring-1 ring-line hover:bg-soft'}`}
      >
        {going ? <CalendarCheck {...ICON} size={16} className="text-primary" /> : <CalendarPlus {...ICON} size={16} />}
        {going ? 'Going' : 'Remind me'}
      </button>
      {going && <ReminderBell plan={state.plan} onChange={(plan) => setState({ ...state, plan })} onUnauthorized={onUnauthorized} />}
      {error && <span className="text-xs text-danger">{error}</span>}
    </span>
  );
}
