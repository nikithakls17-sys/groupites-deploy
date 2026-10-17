import { useEffect, useState } from 'react';
import axios from 'axios';
import ChatWindow from '../components/ChatWindow';
import { getSocket } from '../services/socket';
import { authHeaders } from '../utils/auth';

// Time for today's messages, otherwise the date
function formatWhen(iso) {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function ConversationList({ onOpenChat, onUnauthorized }) {
  const [conversations, setConversations] = useState(null); // null until the first load
  const [error, setError] = useState('');
  const [reloads, setReloads] = useState(0); // bump to fetch again

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/messages/conversations', { headers: authHeaders() })
      .then((res) => {
        if (cancelled) return;
        setConversations(res.data);
        setError('');
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setError('Could not load conversations.');
      });
    return () => {
      cancelled = true;
    };
  }, [reloads, onUnauthorized]);

  // A message to or from me arrived: reload so that conversation moves to the top
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const reload = () => setReloads((n) => n + 1);
    socket.on('message:new', reload);
    return () => {
      socket.off('message:new', reload);
    };
  }, []);

  if (error) {
    return (
      <p className="mt-6 text-sm text-red-600">
        {error}{' '}
        <button type="button" onClick={() => setReloads((n) => n + 1)} className="font-medium underline">
          Try again
        </button>
      </p>
    );
  }

  if (conversations === null) {
    return <p className="mt-6 text-sm text-gray-500 dark:text-gray-400">Loading conversations…</p>;
  }

  if (conversations.length === 0) {
    return (
      <div className="mt-6 rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-gray-200 dark:bg-gray-900 dark:ring-gray-800">
        <p className="font-medium text-gray-900 dark:text-gray-100">No conversations yet</p>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Open a card, find someone&apos;s post, and tap Message to say hi.
        </p>
      </div>
    );
  }

  return (
    <ul className="mt-6 divide-y divide-gray-200 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-200 dark:divide-gray-800 dark:bg-gray-900 dark:ring-gray-800">
      {conversations.map((c) => (
        <li key={c.userId}>
          <button
            type="button"
            onClick={() => onOpenChat({ id: c.userId, name: c.name })}
            className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
              {(c.name || '?').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className="truncate font-medium text-gray-900 dark:text-gray-100">{c.name || 'Unnamed user'}</p>
                <p className="shrink-0 text-xs text-gray-500 dark:text-gray-400">{formatWhen(c.lastCreatedAt)}</p>
              </div>
              {c.lastMessage && (
                <p className="truncate text-sm text-gray-500 dark:text-gray-400">{c.lastMessage}</p>
              )}
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

// My conversations, newest first. Opening one shows Nikitha's ChatWindow.
// chatUser ({ id, name }) lives in App.jsx so a post's Message button can open a chat directly.
export default function Messages({ chatUser, onOpenChat, onCloseChat, onUnauthorized }) {
  if (chatUser) {
    return (
      <div className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6 lg:px-8 dark:bg-gray-950">
        <div className="mx-auto max-w-2xl">
          <button
            type="button"
            onClick={onCloseChat}
            className="text-sm text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
          >
            ← All messages
          </button>
          <div className="mt-4">
            <ChatWindow key={chatUser.id} otherUser={chatUser} onUnauthorized={onUnauthorized} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-12 sm:px-6 lg:px-8 dark:bg-gray-950">
      <div className="mx-auto max-w-2xl">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Messages</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Your conversations, newest first.</p>
        <ConversationList onOpenChat={onOpenChat} onUnauthorized={onUnauthorized} />
      </div>
    </div>
  );
}
