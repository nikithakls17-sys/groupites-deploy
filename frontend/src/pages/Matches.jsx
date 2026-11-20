import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Heart, MessageCircle } from 'lucide-react';
import Avatar from '../components/Avatar';
import { ICON } from '../components/icons';
import { authHeaders } from '../utils/auth';
import { getSocket } from '../services/socket';

const TABS = [
  { key: 'matches', label: 'Matches' },
  { key: 'received', label: 'Who liked you' },
];

const EMPTY = {
  matches: 'No matches yet. When you like someone and they like you back, they show up here.',
  received: 'Nobody new has liked you yet. People who like you show up here until you like them back.',
};

const where = (p) => [p.city, p.state].filter(Boolean).join(', ');

const primaryButton =
  'flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50';
const quietButton =
  'rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium text-ink hover:bg-soft';
const dangerButton =
  'rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium text-danger hover:bg-soft disabled:opacity-50';

function PersonCard({
  person,
  tab,
  busy,
  confirming,
  onOpenProfile,
  onMessage,
  onLikeBack,
  onAskUnmatch,
  onCancelUnmatch,
  onUnmatch,
}) {
  return (
    <li className="flex items-start gap-4 rounded-2xl border border-line bg-surface p-4">
      <button type="button" onClick={() => onOpenProfile(person.id)} aria-label={`Open ${person.name}'s profile`}>
        <Avatar src={person.avatar} name={person.name} className="h-14 w-14 text-xl" />
      </button>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onOpenProfile(person.id)}
          className="text-left text-base font-semibold text-ink hover:underline"
        >
          {person.name}
        </button>
        {where(person) && <p className="text-sm text-muted">{where(person)}</p>}
        {person.bio && <p className="mt-1 line-clamp-2 text-sm text-ink">{person.bio}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {tab === 'matches' ? (
            <button
              type="button"
              onClick={() => onMessage({ id: person.id, name: person.name, avatar: person.avatar })}
              className={primaryButton}
            >
              <MessageCircle {...ICON} />
              Message
            </button>
          ) : (
            <button type="button" disabled={busy} onClick={() => onLikeBack(person)} className={primaryButton}>
              <Heart {...ICON} />
              Like back
            </button>
          )}
          <button type="button" onClick={() => onOpenProfile(person.id)} className={quietButton}>
            View profile
          </button>
          {tab === 'matches' && !confirming && (
            <button type="button" onClick={() => onAskUnmatch(person.id)} className={quietButton}>
              Unmatch
            </button>
          )}
          {tab === 'matches' && confirming && (
            <>
              <span className="text-sm text-muted">Remove this match?</span>
              <button type="button" disabled={busy} onClick={() => onUnmatch(person)} className={dangerButton}>
                {busy ? 'Removing…' : 'Yes, unmatch'}
              </button>
              <button type="button" disabled={busy} onClick={onCancelUnmatch} className={quietButton}>
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    </li>
  );
}

// Two lists: people who matched with me (we both liked each other) and people who liked me first
export default function Matches({ onOpenProfile, onMessage, onUnauthorized }) {
  const [tab, setTab] = useState('matches');
  const [matches, setMatches] = useState(null); // null until loaded
  const [received, setReceived] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [justMatched, setJustMatched] = useState('');
  const [confirmId, setConfirmId] = useState(null); // the match being asked "Remove this match?"
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const [m, r] = await Promise.all([
        axios.get('/api/likes/matches', { headers: authHeaders() }),
        axios.get('/api/likes/received', { headers: authHeaders() }),
      ]);
      setMatches(m.data);
      setReceived(r.data);
      setError('');
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError('Could not load your matches. Please try again.');
    }
  }, [onUnauthorized]);

  useEffect(() => {
    load();
  }, [load]);

  // Someone liked me, or unmatched me, while this page is open: show it right away
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    socket.on('notify', load);
    return () => socket.off('notify', load);
  }, [load]);

  // Liking someone who already liked me makes a match
  const likeBack = async (person) => {
    setBusyId(person.id);
    setNotice('');
    try {
      const res = await axios.post(`/api/likes/${person.id}`, null, { headers: authHeaders() });
      if (res.data.matched) {
        setJustMatched(person.name);
        setTab('matches');
      }
      await load();
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError('Could not like that person. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  // Remove a match: the person leaves Matches for both of us
  const unmatch = async (person) => {
    setBusyId(person.id);
    setError('');
    try {
      await axios.post(`/api/likes/${person.id}/unmatch`, null, { headers: authHeaders() });
      setConfirmId(null);
      setJustMatched('');
      setNotice(`You unmatched with ${person.name}.`);
      await load();
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      if (err.response?.status === 404) {
        // Already gone (they may have unmatched first)
        setConfirmId(null);
        await load();
        setError('You are no longer matched with that person.');
      } else {
        setError('Could not unmatch. Please try again.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const lists = { matches, received };
  const shown = lists[tab];

  return (
    <div className="min-h-screen bg-page">
      <header className="border-b border-line bg-surface px-4 py-10 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-heading text-ink">Matches</h1>
          <p className="mt-1 text-muted">People you liked who liked you back, and people who liked you first.</p>
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex gap-2" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => {
                setTab(t.key);
                setConfirmId(null);
              }}
              className={
                tab === t.key
                  ? 'rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent'
                  : 'rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-soft'
              }
            >
              {t.label}
              {lists[t.key] ? ` (${lists[t.key].length})` : ''}
            </button>
          ))}
        </div>

        {justMatched && (
          <p role="status" className="mt-4 rounded-lg border border-line bg-soft px-4 py-3 text-sm font-medium text-on-soft">
            It's a match with {justMatched}! Say hi with the Message button.
          </p>
        )}
        {notice && (
          <p role="status" className="mt-4 rounded-lg border border-line bg-soft px-4 py-3 text-sm font-medium text-on-soft">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-600">
            {error}
          </p>
        )}

        {shown === null && !error && <p className="mt-6 text-muted">Loading…</p>}
        {shown && shown.length === 0 && <p className="mt-6 text-muted">{EMPTY[tab]}</p>}
        {shown && shown.length > 0 && (
          <ul className="mt-4 flex flex-col gap-3">
            {shown.map((p) => (
              <PersonCard
                key={p.id}
                person={p}
                tab={tab}
                busy={busyId === p.id}
                confirming={confirmId === p.id}
                onOpenProfile={onOpenProfile}
                onMessage={onMessage}
                onLikeBack={likeBack}
                onAskUnmatch={setConfirmId}
                onCancelUnmatch={() => setConfirmId(null)}
                onUnmatch={unmatch}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

