import { useEffect, useState } from 'react';
import axios from 'axios';
import { authHeaders } from '../utils/auth';
import Avatar from './Avatar';

// People I've blocked, with Unblock. Blocked people vanish from feeds and search,
// so this list (on Settings) is the way back to them.
// bare: no heading of its own (Settings > Privacy gives it one)
export default function BlockedUsers({ onUnauthorized, bare = false }) {
  const [users, setUsers] = useState(null); // null while loading
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/blocks', { headers: authHeaders() })
      .then((res) => !cancelled && setUsers(res.data))
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setError('Could not load the people you blocked.');
      });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized]);

  const unblock = async (id) => {
    setBusyId(id);
    setError('');
    try {
      await axios.delete(`/api/blocks/${id}`, { headers: authHeaders() });
      setUsers((prev) => prev.filter((u) => u.id !== id));
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError('Could not unblock. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className={bare ? '' : 'mt-10'}>
      {!bare && (
        <>
          <h2 className="text-h3 text-ink">Blocked people</h2>
          <p className="mt-1 text-sm text-muted">
            They can’t message you and don’t show up in your feeds or search.
          </p>
        </>
      )}
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      {users === null && !error && <p className="mt-3 text-sm text-muted">Loading…</p>}
      {users?.length === 0 && <p className="mt-3 text-sm text-muted">You haven’t blocked anyone.</p>}
      {users?.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-surface">
          {users.map((u) => (
            <li key={u.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar src={u.avatar} name={u.name} className="h-9 w-9 text-sm" />
              <span className="min-w-0 flex-1 truncate text-ink">{u.name || 'Unnamed user'}</span>
              <button
                type="button"
                onClick={() => unblock(u.id)}
                disabled={busyId === u.id}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft disabled:opacity-50"
              >
                Unblock
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
