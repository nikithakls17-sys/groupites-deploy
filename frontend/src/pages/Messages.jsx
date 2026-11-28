import { useEffect, useState } from 'react';
import axios from 'axios';
import ChatWindow from '../components/ChatWindow';
import GroupChat from '../components/GroupChat';
import Avatar from '../components/Avatar';
import VerifiedBadge from '../components/VerifiedBadge';
import { getSocket } from '../services/socket';
import { authHeaders } from '../utils/auth';
import { ArrowLeft, Users } from 'lucide-react';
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
    <ul aria-label="Direct messages" className="mt-3 divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-sm ring-1 ring-line">
      {conversations.map((c) => {
        const unread = c.unread || 0;
        return (
          <li key={c.userId}>
            <button
              type="button"
              onClick={() => onOpenChat({ id: c.userId, name: c.name, avatar: c.avatar, figure: c.figure, verified: c.verified })}
              className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-soft"
            >
              <Avatar src={c.avatar} name={c.name} figure={c.figure} className="h-10 w-10 text-sm" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className={`truncate text-ink ${unread > 0 ? 'font-semibold' : 'font-medium'}`}>
                    {c.name || 'Unnamed user'}
                    <VerifiedBadge verified={c.verified} compact showUnverified className="ml-1.5 align-middle" />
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

// The post group chats I'm in (as the poster or Interested), latest activity first
function GroupChatList({ onOpenGroup, onUnauthorized }) {
  const [groups, setGroups] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/messages/groups', { headers: authHeaders() })
      .then((res) => !cancelled && setGroups(res.data))
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setError('Could not load group chats.');
      });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized]);

  if (error) return <p className="mt-3 text-sm text-danger">{error}</p>;
  if (groups === null) return <p className="mt-3 text-base text-muted">Loading group chats…</p>;
  if (groups.length === 0) {
    return <p className="mt-3 text-base text-muted">No group chats yet. Press &ldquo;I&apos;m interested&rdquo; on a post to join its chat.</p>;
  }
  return (
    <ul aria-label="Group chats" className="mt-3 divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-sm ring-1 ring-line">
      {groups.map((g) => (
        <li key={g.postId}>
          <button
            type="button"
            onClick={() => onOpenGroup(g)}
            className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-soft"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-soft text-primary">
              <Users {...ICON} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className={`truncate text-ink ${g.unread > 0 ? 'font-semibold' : 'font-medium'}`}>{g.title}</p>
                <p className="shrink-0 text-xs text-muted">{formatWhen(g.lastCreatedAt)}</p>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-base text-muted">
                  {g.lastMessage ? `${g.lastSender}: ${g.lastMessage}` : `${g.category}${g.closed ? ' · closed' : ''}`}
                </p>
                {g.unread > 0 && (
                  <span aria-label={`${g.unread} unread`} className="ml-auto shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-on-accent">
                    {g.unread > 99 ? '99+' : g.unread}
                  </span>
                )}
              </div>
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

// Chats tab: group chats and direct messages. Opening a DM shows Nikitha's ChatWindow.
// chatUser ({ id, name, avatar }) lives in App.jsx so a post's Message button can open a chat directly.
// backLabel: set when the chat was opened from somewhere else ("Back to posts"); Back goes there
export default function Messages({ chatUser, onOpenChat, onCloseChat, backLabel, onUnauthorized }) {
  const [group, setGroup] = useState(null); // the open group chat { postId, title }

  if (group && !chatUser) {
    return (
      <div className="min-h-screen bg-page px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl">
          <button type="button" onClick={() => setGroup(null)} className="flex items-center gap-1.5 text-sm text-muted hover:text-ink">
            <ArrowLeft {...ICON} size={18} />
            All chats
          </button>
          <h2 className="mt-3 truncate text-ink">{group.title}</h2>
          <div className="mt-3">
            <GroupChat key={group.postId} postId={group.postId} onClose={() => setGroup(null)} onLeft={() => setGroup(null)} onUnauthorized={onUnauthorized} />
          </div>
        </div>
      </div>
    );
  }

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
            {backLabel || 'All chats'}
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
        <h1 className="text-ink">Chats</h1>
        <p className="mt-1 text-base text-muted">Group chats from posts you&apos;re part of, and your direct messages.</p>
        <h2 className="mt-8 text-lg text-ink">Group chats</h2>
        <GroupChatList onOpenGroup={setGroup} onUnauthorized={onUnauthorized} />
        <h2 className="mt-8 text-lg text-ink">Direct messages</h2>
        <ConversationList onOpenChat={onOpenChat} onUnauthorized={onUnauthorized} />
      </div>
    </div>
  );
}