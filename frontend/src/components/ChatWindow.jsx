import { useEffect, useRef, useState } from 'react';
import { getConversationPage, sendMessage, USE_MOCK } from '../services/messageService';
import { getSocket } from '../services/socket';
import { getCurrentUserId } from '../utils/auth';
import axios from 'axios';
import Avatar from './Avatar';
import VerifiedBadge from './VerifiedBadge';
import { authHeaders } from '../utils/auth';

const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// One-on-one chat with otherUser ({ id, name, avatar }).
// Render with key={otherUser.id} so state starts fresh per conversation.
export default function ChatWindow({ otherUser, onUnauthorized }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sendError, setSendError] = useState(''); // e.g. one of you blocked the other
  const [text, setText] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const bottomRef = useRef(null);
  const listRef = useRef(null);
  const keepScroll = useRef(null); // the box height before older messages were added
  const me = getCurrentUserId() || 'me'; // 'me' matches the mock service when logged out
  // Verified student or not, shown in the header (safety). Fetched when whoever opened the chat didn't pass it.
  const [verified, setVerified] = useState(typeof otherUser.verified === 'boolean' ? otherUser.verified : null);

  useEffect(() => {
    if (typeof otherUser.verified === 'boolean' || USE_MOCK) return undefined;
    let cancelled = false;
    axios
      .get(`/api/users/${otherUser.id}`, { headers: authHeaders() })
      .then((res) => !cancelled && setVerified(Boolean(res.data.verified)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [otherUser.id, otherUser.verified]);

  // The latest 50 messages
  useEffect(() => {
    let cancelled = false;
    getConversationPage(otherUser.id)
      .then((page) => {
        if (cancelled) return;
        setHasMore(Boolean(page.hasMore));
        // Keep anything that arrived live while this was loading
        setMessages((prev) => {
          const saved = new Set(page.messages.map((m) => m._id));
          return [...page.messages, ...prev.filter((m) => !saved.has(m._id))];
        });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setError('Could not load messages.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [otherUser.id, onUnauthorized]);

  // Real-time: append new messages in this conversation as the server pushes them.
  // Also fires for my own sends (from this or another tab), so skip ids we already have.
  useEffect(() => {
    if (USE_MOCK) return;
    const socket = getSocket();
    if (!socket) return;

    const handleNew = (msg) => {
      const inThisChat =
        (msg.sender === otherUser.id && msg.recipient === me) ||
        (msg.sender === me && msg.recipient === otherUser.id);
      if (!inThisChat) return;
      setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
    };

    socket.on('message:new', handleNew);
    return () => {
      socket.off('message:new', handleNew);
    };
  }, [otherUser.id, me]);

  // New message: scroll to the bottom. Older messages added above: stay where you were reading.
  useEffect(() => {
    const box = listRef.current;
    if (keepScroll.current !== null && box) {
      box.scrollTop = box.scrollHeight - keepScroll.current;
      keepScroll.current = null;
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  // "Load earlier": the 50 messages just before the oldest one showing
  const handleLoadEarlier = async () => {
    if (loadingMore || messages.length === 0) return;
    setLoadingMore(true);
    setMoreError('');
    try {
      const page = await getConversationPage(otherUser.id, messages[0]._id);
      keepScroll.current = listRef.current ? listRef.current.scrollHeight : null;
      setMessages((prev) => {
        const have = new Set(prev.map((m) => m._id));
        return [...page.messages.filter((m) => !have.has(m._id)), ...prev];
      });
      setHasMore(Boolean(page.hasMore));
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setMoreError('Could not load earlier messages. Please try again.');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    // Show it right away; swap in the saved copy (or mark failed) when the server answers
    const tempId = `pending-${Date.now()}`;
    const pending = {
      _id: tempId,
      sender: me,
      recipient: otherUser.id,
      text: trimmed,
      createdAt: new Date().toISOString(),
      status: 'sending',
    };
    setMessages((prev) => [...prev, pending]);
    setText('');

    try {
      const saved = await sendMessage(otherUser.id, trimmed);
      // The socket may have delivered the saved copy first; then just drop the pending one
      setMessages((prev) =>
        prev.some((m) => m._id === saved._id)
          ? prev.filter((m) => m._id !== tempId)
          : prev.map((m) => (m._id === tempId ? saved : m))
      );
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setMessages((prev) => prev.map((m) => (m._id === tempId ? { ...m, status: 'failed' } : m)));
      if (err.response?.status === 403) setSendError(err.response.data?.message || 'You can’t message this person.');
    }
  };

  return (
    <div className="flex h-[calc(100dvh-8rem)] max-h-[720px] min-h-[400px] flex-col overflow-hidden rounded-2xl bg-surface shadow-sm ring-1 ring-line">
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <Avatar src={otherUser.avatar} name={otherUser.name} figure={otherUser.figure} className="h-9 w-9 text-sm" />
        <h2 className="min-w-0 truncate text-h3 text-ink">
          {otherUser.name || 'Unnamed user'}
        </h2>
        {verified !== null && <VerifiedBadge verified={verified} showUnverified className="shrink-0" />}
      </div>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {loading && <p className="text-center text-base text-muted">Loading messages…</p>}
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
          <p className="text-center text-base text-muted">
            No messages yet. Say hi!
          </p>
        )}

        {!loading &&
          !error &&
          messages.map((m) => {
            const mine = m.sender === me;
            return (
              <div key={m._id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className="max-w-[80%] sm:max-w-[70%]">
                  <div
                    className={`whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-base ${
                      mine
                        ? 'rounded-br-sm bg-primary text-on-primary'
                        : 'rounded-bl-sm bg-soft text-on-soft'
                    } ${m.status === 'sending' ? 'opacity-60' : ''}`}
                  >
                    {m.text}
                  </div>
                  <p
                    className={`mt-1 text-xs ${mine ? 'text-right' : 'text-left'} ${
                      m.status === 'failed' ? 'text-danger' : 'text-muted'
                    }`}
                  >
                    {m.status === 'failed'
                      ? 'Failed to send'
                      : m.status === 'sending'
                        ? 'Sending…'
                        : formatTime(m.createdAt)}
                  </p>
                </div>
              </div>
            );
          })}
        <div ref={bottomRef} />
      </div>

      {sendError && <p className="px-4 pt-2 text-sm text-danger">{sendError}</p>}
      <form
        onSubmit={handleSend}
        className="flex items-center gap-2 border-t border-line p-3"
      >
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Message ${otherUser.name || ''}`.trim()}
          disabled={loading || Boolean(error)}
          className="min-w-0 flex-1 rounded-full border border-line bg-surface px-4 py-2 text-base text-ink focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!text.trim() || loading || Boolean(error)}
          className="shrink-0 rounded-full bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </div>
  );
}
