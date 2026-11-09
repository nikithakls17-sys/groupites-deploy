import { useEffect, useState } from 'react';
import axios from 'axios';
import ChatWindow from '../components/ChatWindow';
import Avatar from '../components/Avatar';
import { getSocket } from '../services/socket';
import { authHeaders } from '../utils/auth';
import { ArrowLeft } from 'lucide-react';
import { ICON } from '../components/icons';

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
      <p className="mt-6 text-sm text-danger">
        {error}{' '}
        <button type="button" onClick={() => setReloads((n) => n + 1)} className="font-medium underline">
          Try again
        </button>
      </p>
    );
  }

  if (conversations === null) {
    return <p className="mt-6 text-base text-muted">Loading conversations…</p>;
  }

  if (conversations.length === 0) {
    return (
      <div className="mt-6 rounded-2xl bg-surface p-8 text-center shadow-sm ring-1 ring-line">
        <p className="font-medium text-ink">No conversations yet</p>
        <p className="mt-1 text-base text-muted">
          Open a card, find someone&apos;s post, and tap Message to say hi.
        </p>
      </div>
    );
  }

  return (
    <ul className="mt-6 divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-sm ring-1 ring-line">
      {conversations.map((c) => {
        const unread = c.unread || 0;
        return (
          <li key={c.userId}>
            <button
              type="button"
              onClick={() => onOpenChat({ id: c.userId, name: c.name, avatar: c.avatar })}
              className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-soft"
            >
              <Avatar src={c.avatar} name={c.name} className="h-10 w-10 text-sm" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className={`truncate text-ink ${unread > 0 ? 'font-semibold' : 'font-medium'}`}>
                    {c.name || 'Unnamed user'}
                  </p>
                  <p className="shrink-0 text-xs text-muted">{formatWhen(c.lastCreatedAt)}</p>
                </div>
                <div className="flex items-center justify-between gap-2">
                  {c.lastMessage && (
                    <p className={`truncate text-base ${unread > 0 ? 'font-medium text-ink' : 'text-muted'}`}>
                      {c.lastMessage}
                    </p>
                  )}
                  {unread > 0 && (
                    <span
                      aria-label={`${unread} unread`}
                      className="ml-auto shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-on-accent"
                    >
                      {unread > 99 ? '99+' : unread}
                    </span>
                  )}
                </div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// My conversations, newest first. Opening one shows Nikitha's ChatWindow.
// chatUser ({ id, name, avatar }) lives in App.jsx so a post's Message button can open a chat directly.
export default function Messages({ chatUser, onOpenChat, onCloseChat, onUnauthorized }) {
  if (chatUser) {
    return (
      <div className="min-h-screen bg-page px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl">
          <button
            type="button"
            onClick={onCloseChat}
            className="flex items-center gap-1.5 text-sm text-muted hover:text-ink"
          >
            <ArrowLeft {...ICON} size={18} />
            All messages
          </button>
          <div className="mt-4">
            <ChatWindow key={chatUser.id} otherUser={chatUser} onUnauthorized={onUnauthorized} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl">
        <h1 className="text-ink">Messages</h1>
        <p className="mt-1 text-base text-muted">Your conversations, newest first.</p>
        <ConversationList onOpenChat={onOpenChat} onUnauthorized={onUnauthorized} />
      </div>
    </div>
  );
}