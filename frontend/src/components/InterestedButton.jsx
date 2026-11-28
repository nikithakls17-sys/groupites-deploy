import { useEffect, useState } from 'react';
import axios from 'axios';
import { Check, MessageCircle, Users } from 'lucide-react';
import { authHeaders } from '../utils/auth';
import { ICON } from './icons';
import GroupChat from './GroupChat';
import MeetSafelyNotice from './MeetSafely';
import { INTEREST_CHANGED } from './PlanButton';

const CHAT_BUTTON =
  'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft';

// The "Interested" button on a post. Other people press it to say they'd like to join.
// On your own post it shows how many people are interested, and who.
// The poster and everyone who is interested also get the post's group chat.
// inPerson posts show a short safety notice before joining (components/MeetSafely.jsx).
export default function InterestedButton({ postId, isMine, closed, inPerson = false, author, onOpenProfile, onUnauthorized }) {
  const [state, setState] = useState(null); // { count, mine }; null until loaded
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false); // the poster's list is showing
  const [people, setPeople] = useState(null); // null until loaded
  const [chatOpen, setChatOpen] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false); // the meet-safely notice before joining

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/posts/interested', { params: { ids: postId }, headers: authHeaders() })
      .then((res) => {
        if (!cancelled) setState(res.data[postId] || { count: 0, mine: false });
      })
      .catch((err) => {
        if (!cancelled && err.response?.status === 401) onUnauthorized?.();
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId]);

  // Other people: switch my interest on or off. busy stops a double click sending two requests.
  const toggle = async () => {
    if (busy || !state) return;
    // Joining an in-person meet-up: show the safety notice first
    if (!state.mine && inPerson && !safetyOpen) {
      setSafetyOpen(true);
      return;
    }
    setSafetyOpen(false);
    setBusy(true);
    setError('');
    try {
      const res = state.mine
        ? await axios.delete(`/api/posts/${postId}/interested`, { headers: authHeaders() })
        : await axios.put(`/api/posts/${postId}/interested`, null, { headers: authHeaders() });
      setState(res.data);
      window.dispatchEvent(new Event(INTEREST_CHANGED)); // Going / Remind me depends on it
      if (!res.data.mine) setChatOpen(false); // no longer in the group chat
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || 'Could not save. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  // The poster: show or hide the list of who is interested
  const toggleList = async () => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setPeople(null);
    setError('');
    try {
      const res = await axios.get(`/api/posts/${postId}/interested`, { headers: authHeaders() });
      setPeople(res.data.people);
      setState((prev) => prev && { ...prev, count: res.data.total });
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError('Could not load the list. Please try again.');
      setOpen(false);
    }
  };

  const chatButton = (
    <button type="button" onClick={() => setChatOpen((v) => !v)} aria-expanded={chatOpen} className={CHAT_BUTTON}>
      <MessageCircle {...ICON} />
      Group chat
    </button>
  );
  const chat = chatOpen && (
        <GroupChat
      key={postId}
      postId={postId}
      onClose={() => setChatOpen(false)}
      onUnauthorized={onUnauthorized}
      onLeft={setState}
    />  );

  if (!state) return null;
  if (author?.demo && !isMine) {
    return <p className="mt-3 text-sm text-muted">This is an example post, so it can’t be joined. Find a real one near you!</p>;
  }
  if (closed && !isMine && !state.mine) return null; // closed posts take no new interest

  if (isMine) {
    return (
      <div className="mt-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleList}
            aria-expanded={open}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-ink hover:bg-soft"
          >
            <Users {...ICON} />
            {state.count} interested
          </button>
          {chatButton}
        </div>
        {open && (
          <div className="mt-2 rounded-lg bg-soft p-3 text-sm text-ink">
            {people === null && <p>Loading…</p>}
            {people?.length === 0 && <p>No one has pressed Interested yet.</p>}
            {people?.length > 0 && (
              <ul className="space-y-1">
                {people.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => onOpenProfile?.(p.id)}
                      className="font-medium hover:text-link hover:underline"
                    >
                      {p.name || 'Unnamed user'}
                    </button>
                    {[p.city, p.state].filter(Boolean).length > 0 && (
                      <span className="text-muted"> · {[p.city, p.state].filter(Boolean).join(', ')}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
        {chat}
      </div>
    );
  }

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggle}
          disabled={busy}
          aria-pressed={state.mine}
          className={
            state.mine
              ? 'flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50'
              : 'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft disabled:opacity-50'
          }
        >
          {state.mine ? <Check {...ICON} /> : <Users {...ICON} />}
          {state.mine ? 'Interested' : "I'm interested"}
          {state.count > 0 && <span className="opacity-80">· {state.count}</span>}
        </button>
        {state.mine && chatButton}
      </div>
      {safetyOpen && (
        <MeetSafelyNotice
          authorName={author?.name}
          authorVerified={author?.verified}
          busy={busy}
          onConfirm={toggle}
          onCancel={() => setSafetyOpen(false)}
          onOpenAuthor={author?.id && onOpenProfile ? () => onOpenProfile(author.id) : undefined}
        />
      )}
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      {chat}
    </div>
  );
}