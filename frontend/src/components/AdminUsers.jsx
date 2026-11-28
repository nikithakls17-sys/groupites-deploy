import { useEffect, useState } from 'react';
import axios from 'axios';
import { Search, UserX } from 'lucide-react';
import { ICON } from './icons';
import VerifiedBadge from './VerifiedBadge';
import { authHeaders } from '../utils/auth';

// Admin page > Accounts: find someone by name or email and reset their university verification
// (for demos and support). They keep their posts but can't post until they verify again.
export default function AdminUsers({ onUnauthorized }) {
  const [q, setQ] = useState('');
  const [users, setUsers] = useState([]);
  const [confirm, setConfirm] = useState(''); // id asked "Reset?"
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (q.trim().length < 2) {
      setUsers([]);
      return undefined;
    }
    const t = setTimeout(() => {
      axios
        .get('/api/admin/users', { params: { q }, headers: authHeaders() })
        .then((res) => setUsers(res.data.users))
        .catch((err) => (err.response?.status === 401 ? onUnauthorized?.() : setError('Could not search.')));
    }, 250);
    return () => clearTimeout(t);
  }, [q, onUnauthorized]);

  const reset = async (u) => {
    setError('');
    try {
      const res = await axios.post(`/api/admin/users/${u.id}/reset-verification`, null, { headers: authHeaders() });
      setNote(`${u.name || u.email} is no longer verified.${res.data.freed ? ` Their login email is ${res.data.email} again.` : ''}`);
      setUsers((list) => list.map((x) => (x.id === u.id ? { ...x, verified: false, university: '', email: res.data.email } : x)));
      setConfirm('');
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || 'Could not reset it.');
    }
  };

  return (
    <section aria-labelledby="admin-users" className="mt-10">
      <h2 id="admin-users" className="flex items-center gap-2 text-h3 text-ink">
        <UserX {...ICON} />
        Accounts
      </h2>
      <p className="mt-1 text-sm text-muted">Find an account to reset its university verification (for demos and support). Their posts stay.</p>
      <label className="mt-3 flex items-center gap-2 rounded-lg bg-surface px-3 py-2 ring-1 ring-line focus-within:ring-primary">
        <Search {...ICON} size={16} className="text-muted" />
        <span className="sr-only">Name or email</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or email" className="min-w-0 flex-1 bg-transparent text-ink outline-none" />
      </label>
      {note && (
        <p role="status" className="mt-2 text-sm text-primary">
          {note}
        </p>
      )}
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      <ul className="mt-3 space-y-2">
        {users.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface p-3 ring-1 ring-line">
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-ink">
                {u.name || 'No name'} <VerifiedBadge verified={u.verified} compact showUnverified className="ml-1 align-middle" />
              </span>
              <span className="block break-all text-sm text-muted">
                {u.email}
                {u.verified && u.university ? ` · ${u.university}` : ''}
              </span>
            </span>
            {u.verified &&
              (confirm === u.id ? (
                <span className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => reset(u)} className="min-h-9 rounded-lg bg-danger px-3 py-1.5 text-sm font-medium text-surface">
                    Yes, reset
                  </button>
                  <button type="button" onClick={() => setConfirm('')} className="min-h-9 rounded-lg px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft">
                    Cancel
                  </button>
                </span>
              ) : (
                <button type="button" onClick={() => setConfirm(u.id)} className="min-h-9 rounded-lg px-3 py-1.5 text-sm font-medium text-danger ring-1 ring-line hover:bg-soft">
                  Reset verification
                </button>
              ))}
          </li>
        ))}
      </ul>
    </section>
  );
}
