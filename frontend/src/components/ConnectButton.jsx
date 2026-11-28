import { useEffect, useState } from 'react';
import axios from 'axios';
import { Check, Clock, UserCheck, UserPlus } from 'lucide-react';
import { ICON } from './icons';
import { authHeaders } from '../utils/auth';

// Connect with someone (replaced liking people): Connect -> Requested (press again to cancel)
// -> Connected. When they asked me first it says Accept. Finds out the status itself; several
// buttons for the same person on one page share one request.
const cache = new Map(); // userId -> Promise<status>
const statusOf = (userId) => {
  if (!cache.has(userId)) {
    cache.set(
      userId,
      axios
        .get(`/api/connections/status/${userId}`, { headers: authHeaders() })
        .then((r) => r.data.status)
        .catch((err) => {
          cache.delete(userId);
          throw err;
        })
    );
  }
  return cache.get(userId);
};
export const forgetConnection = (userId) => cache.delete(String(userId));

const LOOK = {
  none: { label: 'Connect', icon: UserPlus, className: 'bg-primary text-on-primary hover:bg-primary-hover' },
  received: { label: 'Accept', icon: Check, className: 'bg-primary text-on-primary hover:bg-primary-hover' },
  sent: { label: 'Requested', icon: Clock, className: 'text-muted ring-1 ring-line hover:bg-soft', title: 'Waiting for them. Press to cancel the request.' },
  connected: { label: 'Connected', icon: UserCheck, className: 'text-ink ring-1 ring-line hover:bg-soft', title: 'You’re connected' },
};

export default function ConnectButton({ userId, onUnauthorized, onChange, small = false }) {
  const id = String(userId);
  const [status, setStatus] = useState(null); // null while loading
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    statusOf(id)
      .then((s) => !cancelled && setStatus(s))
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setStatus('none');
      });
    return () => {
      cancelled = true;
    };
  }, [id, onUnauthorized]);

  if (!status || status === 'self') return null;
  const look = LOOK[status] || LOOK.none;
  const Icon = look.icon;

  const press = async () => {
    if (busy || status === 'connected') return; // removing happens on the Connections page
    setBusy(true);
    setError('');
    try {
      let next;
      if (status === 'sent') next = (await axios.delete(`/api/connections/${id}`, { headers: authHeaders() })).data.status;
      else if (status === 'received') next = (await axios.post(`/api/connections/${id}/accept`, null, { headers: authHeaders() })).data.status;
      else next = (await axios.post(`/api/connections/${id}`, null, { headers: authHeaders() })).data.status;
      cache.set(id, Promise.resolve(next));
      setStatus(next);
      onChange?.(next);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || 'Could not update. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        onClick={press}
        disabled={busy}
        title={look.title}
        aria-label={status === 'sent' ? 'Requested: press to cancel the request' : undefined}
        className={`flex min-h-9 items-center gap-1.5 rounded-lg ${small ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm'} font-medium disabled:opacity-60 ${look.className}`}
      >
        <Icon {...ICON} size={small ? 14 : 18} />
        {look.label}
      </button>
      {error && (
        <span role="alert" className="mt-1 text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
