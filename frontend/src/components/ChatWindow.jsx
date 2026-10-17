import { useEffect, useRef, useState } from 'react';
import { getConversation, sendMessage, USE_MOCK } from '../services/messageService';
import { getSocket } from '../services/socket';
import { getCurrentUserId } from '../utils/auth';

const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// One-on-one chat with otherUser ({ id, name }).
// Render with key={otherUser.id} so state starts fresh per conversation.
export default function ChatWindow({ otherUser, onUnauthorized }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const bottomRef = useRef(null);
  const me = getCurrentUserId() || 'me'; // 'me' matches the mock service when logged out

  useEffect(() => {
    let cancelled = false;
    getConversation(otherUser.id)
      .then((data) => {
        if (!cancelled) setMessages(data);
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

  // Keep the newest message in view
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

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
    }
  };

  return (
    <div className="flex h-[calc(100dvh-8rem)] max-h-[720px] min-h-[400px] flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-200 dark:bg-gray-900 dark:ring-gray-800">
      <div className="flex items-center gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
          {(otherUser.name || '?').charAt(0).toUpperCase()}
        </div>
        <h2 className="truncate text-base font-semibold text-gray-900 dark:text-gray-100">
          {otherUser.name || 'Unnamed user'}
        </h2>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {loading && <p className="text-center text-sm text-gray-500 dark:text-gray-400">Loading messages…</p>}
        {!loading && error && <p className="text-center text-sm text-red-600">{error}</p>}
        {!loading && !error && messages.length === 0 && (
          <p className="text-center text-sm text-gray-500 dark:text-gray-400">
            No messages yet. Say hi 👋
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
                    className={`whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-sm ${
                      mine
                        ? 'rounded-br-sm bg-indigo-600 text-white'
                        : 'rounded-bl-sm bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-100'
                    } ${m.status === 'sending' ? 'opacity-60' : ''}`}
                  >
                    {m.text}
                  </div>
                  <p
                    className={`mt-1 text-xs ${mine ? 'text-right' : 'text-left'} ${
                      m.status === 'failed' ? 'text-red-600' : 'text-gray-400 dark:text-gray-500'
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

      <form
        onSubmit={handleSend}
        className="flex items-center gap-2 border-t border-gray-200 p-3 dark:border-gray-800"
      >
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Message ${otherUser.name || ''}`.trim()}
          disabled={loading || Boolean(error)}
          className="min-w-0 flex-1 rounded-full border border-gray-300 bg-white px-4 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 focus:outline-none disabled:opacity-50 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
        />
        <button
          type="submit"
          disabled={!text.trim() || loading || Boolean(error)}
          className="shrink-0 rounded-full bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </div>
  );
}
