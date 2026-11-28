import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Bell, BellOff, Check } from 'lucide-react';
import { ICON } from './icons';
import { authHeaders } from '../utils/auth';

// The bell on something I'm going to: turn its reminder off or on, or change when it comes
// (my default, the morning of, 1 hour before, both, or a custom time like "2 hours before").
// Turning it off never removes me from the event.
const CHOICES = [
  [null, 'My default'],
  ['morning', 'Morning of (8 AM)'],
  ['hour', '1 hour before'],
  ['both', 'Morning of and 1 hour before'],
  ['custom', 'Custom'],
  ['off', 'Off'],
];

export const timingText = (plan) => {
  if (plan.effectiveTiming === 'off') return 'Reminders off';
  if (plan.effectiveTiming === 'custom' && plan.customMinutes) {
    const m = plan.customMinutes;
    return m % 60 === 0 ? `${m / 60} hour${m === 60 ? '' : 's'} before` : `${m} min before`;
  }
  return { morning: 'Morning of', hour: '1 hour before', both: 'Morning of + 1 hour before' }[plan.effectiveTiming] || '';
};

export default function ReminderBell({ plan, onChange, onUnauthorized }) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(plan.customMinutes ? String(plan.customMinutes / 60) : '2');
  const [error, setError] = useState('');
  const box = useRef(null);
  const off = plan.effectiveTiming === 'off';

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => !box.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const choose = async (timing) => {
    setError('');
    const hours = Number(custom);
    if (timing === 'custom' && !(hours > 0 && hours <= 168)) return setError('Pick between 0.1 and 168 hours');
    try {
      const res = await axios.put(
        `/api/plans/${plan.id}/reminders`,
        { timing, ...(timing === 'custom' && { customMinutes: Math.round(hours * 60) }) },
        { headers: authHeaders() }
      );
      onChange?.(res.data.plan);
      setOpen(false);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || 'Could not change it');
    }
  };

  return (
    <span ref={box} className="relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Reminder: ${timingText(plan)}. Change it`}
        title={timingText(plan)}
        className={`flex h-9 min-w-9 items-center justify-center gap-1 rounded-lg px-2 text-sm ring-1 ring-line hover:bg-soft ${off ? 'text-muted' : 'text-primary'}`}
      >
        {off ? <BellOff {...ICON} size={16} /> : <Bell {...ICON} size={16} />}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-1 w-64 rounded-xl bg-surface p-2 text-sm shadow-xl ring-1 ring-line">
          <p className="px-2 pb-1 text-xs text-muted">Remind me…</p>
          {CHOICES.map(([value, label]) => {
            const on = (plan.timing ?? null) === value;
            return (
              <div key={label}>
                <button type="button" role="menuitemradio" aria-checked={on} onClick={() => choose(value)} className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-ink hover:bg-soft">
                  {label}
                  {on && <Check {...ICON} size={14} className="text-primary" />}
                </button>
                {value === 'custom' && (
                  <label className="flex items-center gap-2 px-2 pb-1 text-xs text-muted">
                    <input type="number" min="0.1" max="168" step="0.5" value={custom} onChange={(e) => setCustom(e.target.value)} className="w-16 rounded-md border border-line bg-surface px-2 py-1 text-ink" aria-label="Hours before" />
                    hours before
                  </label>
                )}
              </div>
            );
          })}
          {error && <p className="px-2 pt-1 text-xs text-danger">{error}</p>}
          <p className="px-2 pt-1 text-xs text-muted">Turning it off keeps you going.</p>
        </div>
      )}
    </span>
  );
}
