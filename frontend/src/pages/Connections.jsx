import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Check, MessageCircle, UserMinus, UserPlus, X } from 'lucide-react';
import Avatar from '../components/Avatar';
import VerifiedBadge from '../components/VerifiedBadge';
import { ICON } from '../components/icons';
import { forgetConnection } from '../components/ConnectButton';
import { LoadError, Loading } from '../components/PageStates';
import { authHeaders } from '../utils/auth';
import { getSocket } from '../services/socket';

// Connections (replaced Matches): people you know from activities and projects.
// Tabs: My connections, Requests (waiting for my answer), Sent. Below: People you may want to know.
const TABS = [
  { key: 'connections', label: 'My connections' },
  { key: 'received', label: 'Requests' },
  { key: 'sent', label: 'Sent' },
];
const EMPTY = {
  connections: 'No connections yet. Connect with people from posts, profiles or the suggestions below.',
  received: 'No requests waiting for you.',
  sent: 'You haven’t sent any requests that are still waiting.',
};

const quiet = 'flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft disabled:opacity-50';
const primary = 'flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50';

function Person({ person, onOpenProfile, children, why }) {
  return (
    <li className="flex flex-wrap items-start gap-3 rounded-2xl bg-surface p-4 shadow-sm ring-1 ring-line sm:flex-nowrap">
      <button type="button" onClick={() => onOpenProfile(person.id)} aria-label={`Open ${person.name}'s profile`} className="shrink-0">
        <Avatar src={person.avatar} name={person.name} figure={person.figure} className="h-12 w-12 text-lg" />
      </button>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => onOpenProfile(person.id)} className="text-left font-semibold text-ink hover:underline">
          {person.name}
        </button>
        <VerifiedBadge verified={person.verified} compact className="ml-1.5 align-middle" />
        <p className="text-sm text-muted">{[person.university, person.place].filter(Boolean).join(' · ')}</p>
        {why && <p className="mt-0.5 text-sm font-medium text-primary">{why}</p>}
      </div>
      <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">{children}</div>
    </li>
  );
}

export default function Connections({ onOpenProfile, onMessage, onChanged, onUnauthorized }) {
  const [tab, setTab] = useState('connections');
  const [lists, setLists] = useState(null);
  const [people, setPeople] = useState(null); // suggestions
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(''); // id being changed
  const [confirm, setConfirm] = useState(''); // id asked "Remove?"
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async () => {
    try {
      const [l, s] = await Promise.all([
        axios.get('/api/connections', { headers: authHeaders() }),
        axios.get('/api/connections/suggestions', { headers: authHeaders() }),
      ]);
      setLists(l.data);
      setPeople(s.data.people);
      setError(null);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    load();
  }, [load, attempt]);

  // Live: a new request or an accepted one refreshes the lists
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    socket.on('notify', load);
    return () => socket.off('notify', load);
  }, [load]);

  const act = async (id, method, url) => {
    setBusy(id);
    try {
      await axios({ method, url, headers: authHeaders() });
      forgetConnection(id);
      setConfirm('');
      await load();
      onChanged?.();
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err);
    } finally {
      setBusy('');
    }
  };

  if (error && !lists) return <LoadError error={error} what="your connections" onRetry={() => setAttempt((n) => n + 1)} />;
  if (!lists) return <Loading label="Loading your connections…" />;
  const shown = lists[tab] || [];

  return (
    <div className="min-h-screen bg-page px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-ink">Connections</h1>
        <p className="mt-1 text-muted">People you do activities and projects with. Connections can message each other.</p>

        <div role="tablist" aria-label="Connections" className="mt-6 flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`flex min-h-9 items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium ${tab === t.key ? 'bg-primary text-on-primary' : 'bg-surface text-ink ring-1 ring-line hover:bg-soft'}`}
            >
              {t.label}
              {lists[t.key]?.length > 0 && (
                <span className={`rounded-full px-1.5 text-xs ${tab === t.key ? 'bg-on-primary/20' : 'bg-soft'}`}>{lists[t.key].length}</span>
              )}
            </button>
          ))}
        </div>

        <ul className="mt-4 space-y-3" aria-label={TABS.find((t) => t.key === tab).label}>
          {shown.length === 0 && <li className="rounded-2xl bg-surface p-5 text-sm text-muted ring-1 ring-line">{EMPTY[tab]}</li>}
          {shown.map((p) => (
            <Person key={p.id} person={p} onOpenProfile={onOpenProfile}>
              {tab === 'connections' && (
                <>
                  <button type="button" className={primary} onClick={() => onMessage({ id: p.id, name: p.name, avatar: p.avatar })}>
                    <MessageCircle {...ICON} size={16} />
                    Message
                  </button>
                  {confirm === p.id ? (
                    <>
                      <button type="button" className={`${quiet} text-danger`} disabled={busy === p.id} onClick={() => act(p.id, 'delete', `/api/connections/${p.id}`)}>
                        Yes, remove
                      </button>
                      <button type="button" className={quiet} onClick={() => setConfirm('')}>
                        Keep
                      </button>
                    </>
                  ) : (
                    <button type="button" className={quiet} onClick={() => setConfirm(p.id)}>
                      <UserMinus {...ICON} size={16} />
                      Remove
                    </button>
                  )}
                </>
              )}
              {tab === 'received' && (
                <>
                  <button type="button" className={primary} disabled={busy === p.id} onClick={() => act(p.id, 'post', `/api/connections/${p.id}/accept`)}>
                    <Check {...ICON} size={16} />
                    Accept
                  </button>
                  <button type="button" className={quiet} disabled={busy === p.id} onClick={() => act(p.id, 'post', `/api/connections/${p.id}/decline`)}>
                    <X {...ICON} size={16} />
                    Decline
                  </button>
                </>
              )}
              {tab === 'sent' && (
                <button type="button" className={quiet} disabled={busy === p.id} onClick={() => act(p.id, 'delete', `/api/connections/${p.id}`)}>
                  Cancel request
                </button>
              )}
            </Person>
          ))}
        </ul>

        <h2 className="mt-10 text-h3 text-ink">People you may want to know</h2>
        <p className="mt-1 text-sm text-muted">Shared skills, the same university or nearby. Each one says why.</p>
        <ul className="mt-4 space-y-3">
          {people?.length === 0 && <li className="rounded-2xl bg-surface p-5 text-sm text-muted ring-1 ring-line">No suggestions right now. Add more skills & interests to find people.</li>}
          {(people || []).map((p) => (
            <Person key={p.id} person={p} why={p.why} onOpenProfile={onOpenProfile}>
              <button type="button" className={primary} disabled={busy === p.id} onClick={() => act(p.id, 'post', `/api/connections/${p.id}`)}>
                <UserPlus {...ICON} size={16} />
                Connect
              </button>
              <button type="button" className={quiet} disabled={busy === p.id} onClick={() => act(p.id, 'post', `/api/connections/suggestions/${p.id}/hide`)}>
                Not now
              </button>
            </Person>
          ))}
        </ul>
      </div>
    </div>
  );
}
