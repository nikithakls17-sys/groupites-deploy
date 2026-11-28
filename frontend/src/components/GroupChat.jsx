import { useEffect, useRef, useState } from 'react';
import StickFigure from './StickFigure';
import VerifiedBadge from './VerifiedBadge';
import axios from 'axios';
import { X } from 'lucide-react';
import { getSocket } from '../services/socket';
import { authHeaders, getCurrentUserId } from '../utils/auth';
import { ICON } from './icons';

const MAX_TEXT = 2000; // matches backend/routes/groupChat.js
const TYPING_EVERY_MS = 2000; // while I type, tell the others at most this often
const TYPING_STOP_MS = 3000; // no key pressed for this long = I stopped typing
const TYPING_SHOWN_MS = 5000; // someone's "typing" goes away if no news comes for this long (e.g. lost signal)

const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// "Jordan", "Jordan and Priya", "Jordan, Priya and Sam", "Jordan, Priya and 2 others"
function nameList(names) {
  if (names.length <= 2) return names.join(' and ');
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} others`;
}

// Read marks by user id: { name, lastRead }. Keeps the further one (message ids grow over time).
function withRead(reads, user, lastRead) {
  const id = String(user.id);
  const mark = String(lastRead);
  const had = reads[id];
  if (had && had.lastRead >= mark) return reads;
  return { ...reads, [id]: { name: user.name || had?.name || 'Someone', lastRead: mark } };
}

function without(obj, key) {
  const next = { ...obj };
  delete next[key];
  return next;
}

// The group chat of one post: whoever wrote it and everyone who pressed Interested.
// Render with key={postId} so state starts fresh per post.
// onLeft runs after the user leaves (so the Interested button can update itself).
export default function GroupChat({ postId, onClose, onUnauthorized, onLeft }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sendError, setSendError] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [closed, setClosed] = useState(false);
  const [isAuthor, setIsAuthor] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const [reads, setReads] = useState({}); // how far each member has read, for "Seen by"
  const [typers, setTypers] = useState({}); // user id -> name: who else is typing right now
  const listRef = useRef(null);
  const keepScroll = useRef(null); // the box height before older messages were added
  const typerTimers = useRef({}); // user id -> timer that hides their "typing"
  const typingSentAt = useRef(0); // when I last said I'm typing; 0 = not typing
  const stopTimer = useRef(null);
  const lastReported = useRef(null); // the newest message I've told the server I read
  const me = getCurrentUserId();

  // The latest messages
  useEffect(() => {
    let cancelled = false;
    axios
      .get(`/api/posts/${postId}/chat`, { headers: authHeaders() })
      .then((res) => {
        if (cancelled) return;
        setClosed(Boolean(res.data.closed));
        setIsAuthor(Boolean(res.data.isAuthor));
        setHasMore(Boolean(res.data.hasMore));
        setReads((prev) => (res.data.reads || []).reduce((all, r) => withRead(all, r.user, r.lastRead), prev));
        // Keep anything that arrived live while this was loading
        setMessages((prev) => {
          const saved = new Set(res.data.messages.map((m) => m.id));
          return [...res.data.messages, ...prev.filter((m) => !saved.has(m.id))];
        });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setError(
          err.response?.status === 403
            ? 'Only the poster and the people who are interested can use this chat.'
            : 'Could not load the chat.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId]);

  // New messages, live. Joins the post's room (again after a dropped connection).
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;

    const join = () => socket.emit('group:join', postId, () => {});
    const stopShowingTyping = (id) => {
      clearTimeout(typerTimers.current[id]);
      setTypers((prev) => (id in prev ? without(prev, id) : prev));
    };
    const handleNew = (msg) => {
      if (String(msg.post) !== String(postId)) return;
      // My own sends arrive twice (the reply and the room), so skip ids we already have
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      if (msg.sender) stopShowingTyping(String(msg.sender.id)); // they've sent it
    };
    // "Seen by": someone in the chat read up to a message
    const handleSeen = (e) => {
      if (String(e.post) !== String(postId)) return;
      setReads((prev) => withRead(prev, e.user, e.lastRead));
    };
    // "… is typing": shown until they stop, send, or go quiet for TYPING_SHOWN_MS
    const handleTyping = (e) => {
      const id = String(e.user.id);
      if (String(e.post) !== String(postId) || id === String(me)) return;
      if (!e.typing) return stopShowingTyping(id);
      clearTimeout(typerTimers.current[id]);
      setTypers((prev) => (prev[id] ? prev : { ...prev, [id]: e.user.name || 'Someone' }));
      typerTimers.current[id] = setTimeout(() => stopShowingTyping(id), TYPING_SHOWN_MS);
    };

    const timers = typerTimers.current;
    join();
    socket.on('connect', join);
    socket.on('group:message', handleNew);
    socket.on('group:seen', handleSeen);
    socket.on('group:typing', handleTyping);
    return () => {
      socket.off('connect', join);
      socket.off('group:message', handleNew);
      socket.off('group:seen', handleSeen);
      socket.off('group:typing', handleTyping);
      Object.values(timers).forEach(clearTimeout);
    };
  }, [postId, me]);

  // Tell the server how far I've read: the newest message showing, when it changes and when I come
  // back to this tab (nothing is "seen" while the tab is in the background)
  useEffect(() => {
    const report = () => {
      const last = messages[messages.length - 1];
      if (!last || loading || error || document.visibilityState !== 'visible') return;
      if (lastReported.current === last.id) return;
      const socket = getSocket();
      if (!socket) return;
      lastReported.current = last.id;
      socket.emit('group:read', postId, last.id);
    };
    report();
    document.addEventListener('visibilitychange', report);
    return () => document.removeEventListener('visibilitychange', report);
  }, [messages, loading, error, postId]);

  // Closing the chat mid-sentence: stop showing me as typing
  useEffect(
    () => () => {
      clearTimeout(stopTimer.current);
      if (typingSentAt.current) getSocket()?.emit('group:typing', postId, false);
    },
    [postId]
  );

  // New message: scroll to the bottom. Older messages added above: stay where you were reading.
  useEffect(() => {
    const box = listRef.current;
    if (!box) return;
    if (keepScroll.current !== null) {
      box.scrollTop = box.scrollHeight - keepScroll.current;
      keepScroll.current = null;
    } else {
      box.scrollTop = box.scrollHeight;
    }
  }, [messages]);

  // "Load earlier": the 50 messages just before the oldest one showing
  const handleLoadEarlier = async () => {
    if (loadingMore || messages.length === 0) return;
    setLoadingMore(true);
    setMoreError('');
    try {
      const res = await axios.get(`/api/posts/${postId}/chat`, {
        params: { before: messages[0].id },
        headers: authHeaders(),
      });
      keepScroll.current = listRef.current ? listRef.current.scrollHeight : null;
      setMessages((prev) => {
        const have = new Set(prev.map((m) => m.id));
        return [...res.data.messages.filter((m) => !have.has(m.id)), ...prev];
      });
      setHasMore(Boolean(res.data.hasMore));
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setMoreError('Could not load earlier messages. Please try again.');
    } finally {
      setLoadingMore(false);
    }
  };

  // Tell the others I stopped typing (if I'd said I was)
  const stopTyping = () => {
    clearTimeout(stopTimer.current);
    if (!typingSentAt.current) return;
    typingSentAt.current = 0;
    getSocket()?.emit('group:typing', postId, false);
  };

  // Typing: "I'm typing" at most every TYPING_EVERY_MS, and "stopped" after TYPING_STOP_MS without a key
  const handleTextChange = (value) => {
    setText(value);
    if (!value.trim()) return stopTyping();
    const socket = getSocket();
    if (!socket) return;
    clearTimeout(stopTimer.current);
    stopTimer.current = setTimeout(stopTyping, TYPING_STOP_MS);
    if (Date.now() - typingSentAt.current > TYPING_EVERY_MS) {
      typingSentAt.current = Date.now();
      socket.emit('group:typing', postId, true);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending || closed) return;

    stopTyping();
    setSending(true);
    setSendError('');
    try {
      const res = await axios.post(
        `/api/posts/${postId}/chat`,
        { text: trimmed },
        { headers: authHeaders() }
      );
      setMessages((prev) => (prev.some((m) => m.id === res.data.id) ? prev : [...prev, res.data]));
      setText('');
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setSendError(err.response?.data?.message || 'Could not send. Please try again.');
    } finally {
      setSending(false);
    }
  };

  // Leaving = no longer Interested, so the server stops sending this chat to me
  const handleLeave = async () => {
    setLeaving(true);
    setLeaveError('');
    try {
      const res = await axios.delete(`/api/posts/${postId}/interested`, { headers: authHeaders() });
      onLeft?.(res.data);
      onClose?.();
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setLeaveError(err.response?.data?.message || 'Could not leave the chat. Please try again.');
      setConfirmLeave(false);
    } finally {
      setLeaving(false);
    }
  };

  const inputOff = loading || Boolean(error) || closed;

  // "Seen by": everyone else who has read up to the newest message (not me, not whoever sent it)
  const newest = messages[messages.length - 1];
  const seenBy = newest
    ? Object.entries(reads)
        .filter(([id, r]) => id !== String(me) && id !== String(newest.sender?.id) && r.lastRead >= String(newest.id))
        .map(([, r]) => r.name)
    : [];
  const typingNames = Object.values(typers);

  return (
    <div className="mt-3 flex h-80 flex-col overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2">
        <h3 className="text-sm font-semibold text-ink">Group chat</h3>
        <div className="flex items-center gap-2">
          {!loading && !error && !isAuthor && !confirmLeave && (
            <button
              type="button"
              onClick={() => setConfirmLeave(true)}
              className="rounded-lg px-2 py-1 text-xs font-medium text-danger hover:bg-soft"
            >
              Leave
            </button>
          )}
          {confirmLeave && (
            <>
              <span className="text-xs text-muted">Leave this chat?</span>
              <button
                type="button"
                onClick={handleLeave}
                disabled={leaving}
                className="rounded-lg px-2 py-1 text-xs font-medium text-danger hover:bg-soft disabled:opacity-50"
              >
                {leaving ? 'Leaving…' : 'Yes, leave'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmLeave(false)}
                disabled={leaving}
                className="rounded-lg px-2 py-1 text-xs font-medium text-ink hover:bg-soft"
              >
                Cancel
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close group chat"
            className="rounded-lg p-1 text-ink hover:bg-soft"
          >
            <X {...ICON} size={18} />
          </button>
        </div>
      </div>

      {closed && (
        <p className="border-b border-line bg-soft px-4 py-2 text-center text-sm text-ink">
          This post is closed. You can read the chat, but no new messages can be sent.
        </p>
      )}
      {leaveError && <p className="px-4 pt-2 text-sm text-danger">{leaveError}</p>}

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {loading && <p className="text-center text-sm text-muted">Loading messages…</p>}
        {!loading && error && <p className="text-center text-sm text-danger">{error}</p>}

        {!loading && !error && hasMore && (
          <div className="text-center">
            <button
              type="button"
              onClick={handleLoadEarlier}
              disabled={loadingMore}
              className="rounded-full px-3 py-1 text-xs font-medium text-ink ring-1 ring-line hover:bg-soft disabled:opacity-50"
            >
              {loadingMore ? 'Loading…' : 'Load earlier'}
            </button>
            {moreError && <p className="mt-1 text-xs text-danger">{moreError}</p>}
          </div>
        )}

        {!loading && !error && messages.length === 0 && (
          <p className="text-center text-sm text-muted">
            {closed ? 'No messages were sent in this chat.' : 'No messages yet. Say hi to the group!'}
          </p>
        )}

        {!error &&
          messages.map((m) => {
            const mine = m.sender?.id === me;
            return (
              <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className="max-w-[80%]">
                  {!mine && (
                    <p className="mb-0.5 flex items-end gap-1 text-xs font-medium text-muted">
                      <StickFigure figure={m.sender?.figure} size={20} />
                      {m.sender?.name || 'Unnamed user'}
                      {m.sender && <VerifiedBadge verified={m.sender.verified} compact showUnverified />}
                    </p>
                  )}
                  <div
                    className={`whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${
                      mine ? 'rounded-br-sm bg-primary text-on-primary' : 'rounded-bl-sm bg-soft text-on-soft'
                    }`}
                  >
                    {m.text}
                  </div>
                  <p className={`mt-0.5 text-xs text-muted ${mine ? 'text-right' : 'text-left'}`}>
                    {formatTime(m.createdAt)}
                    {m === newest && seenBy.length > 0 && ` · Seen by ${nameList(seenBy)}`}
                  </p>
                </div>
              </div>
            );
          })}
      </div>

      {/* Who else is typing. Always there (empty when nobody is) so screen readers announce changes. */}
      <p aria-live="polite" className="h-5 truncate px-4 pt-1 text-xs italic text-muted">
        {typingNames.length > 0 &&
          `${nameList(typingNames)} ${typingNames.length === 1 ? 'is' : 'are'} typing…`}
      </p>

      {sendError && <p className="px-4 pt-2 text-sm text-danger">{sendError}</p>}
      <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-line p-3">
        <input
          type="text"
          value={text}
          maxLength={MAX_TEXT}
          onChange={(e) => handleTextChange(e.target.value)}
          onBlur={stopTyping}
          placeholder={closed ? 'This post is closed' : 'Message the group'}
          disabled={inputOff}
          className="min-w-0 flex-1 rounded-full border border-line bg-surface px-4 py-2 text-sm text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!text.trim() || sending || inputOff}
          className="shrink-0 rounded-full bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </div>
  );
}