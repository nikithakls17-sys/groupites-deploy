import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { getSocket } from '../services/socket';
import { authHeaders } from '../utils/auth';
import Avatar from '../components/Avatar';
import NotificationSettings from '../components/NotificationSettings';
import { Settings } from 'lucide-react';
import { ICON } from '../components/icons';

const timeAgo = (iso) => {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
};

// What each kind of notification says
function describe(item) {
  switch (item.type) {
    case 'message':
      return {
        title: `${item.name} sent you ${item.count === 1 ? 'a message' : `${item.count} messages`}`,
        detail: item.text,
      };
    case 'connection_request':
      return { title: `${item.name} wants to connect`, detail: 'Accept or decline on Connections' };
    case 'connection_accepted':
      return { title: `${item.name} accepted your request`, detail: 'You’re connected: say hello' };
    case 'connection_post':
      return { title: `${item.name} posted something new`, detail: [item.category, item.text && `“${item.text}”`].filter(Boolean).join(' · ') };
    case 'post_fits_skills':
      return { title: 'A new post fits your skills', detail: item.text };
    case 'reminder': {
      // "Reminder: Title · Mon, Nov 30, 5:30 PM CST" -> the title, and the time on its own line
      const cut = item.text.lastIndexOf(' · ');
      return cut > 0 ? { title: item.text.slice(0, cut), detail: item.text.slice(cut + 3) } : { title: item.text, detail: '' };
    }
    case 'plan_changed':
      return { title: item.text, detail: 'Something you’re going to changed' };
    case 'calendar_connected':
      return { title: 'Your university’s calendar is connected', detail: item.text };
    case 'campus_event':
      return { title: `Campus event for you: ${item.eventTitle}`, detail: item.text };
    default:
      return {
        title: `${item.name} is interested in your post`,
        detail: [item.category, item.snippet && `“${item.snippet}”`].filter(Boolean).join(' · '),
      };
  }
}

// The notifications panel: messages, connection requests, people interested in my posts, posts that
// fit my skills, posts from connections and campus events for me.
//   onOpenMessage({ id, name, avatar }), onOpenConnections(), onOpenUniversity(), onOpenPost({ id, category }): where a click goes
//   onChanged(): the side-menu badges should re-read their counts
export default function Notifications({ onOpenMessage, onOpenConnections, onOpenUniversity, onOpenPlans, onOpenPost, onChanged, onUnauthorized }) {
  const [stopped, setStopped] = useState({}); // planId -> true once "Stop reminding me" was pressed
  const stop = async (planId) => {
    try {
      await axios.post(`/api/plans/${planId}/stop`, null, { headers: authHeaders() });
      setStopped((s) => ({ ...s, [planId]: true }));
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
    }
  };
  const [items, setItems] = useState(null); // null until loaded
  const [error, setError] = useState('');
  const [marking, setMarking] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await axios.get('/api/notifications/recent', { headers: authHeaders() });
      setItems(res.data.items);
      setError('');
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError('Could not load your notifications.');
    }
  }, [onUnauthorized]);

  useEffect(() => {
    load();
  }, [load]);

  // Live: a new message, like or interested person refreshes the list
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    socket.on('message:new', load);
    socket.on('notify', load);
    return () => {
      socket.off('message:new', load);
      socket.off('notify', load);
    };
  }, [load]);

  const markAllRead = async () => {
    setMarking(true);
    try {
      await axios.post('/api/notifications/read-all', null, { headers: authHeaders() });
      await load();
      onChanged?.(); // clears the side-menu badges
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError('Could not mark everything as read. Please try again.');
    } finally {
      setMarking(false);
    }
  };

  const open = (item) => {
    if (item.type === 'message') {
      onOpenMessage?.({ id: item.userId, name: item.name, avatar: item.avatar });
    } else if (item.type === 'interested') {
      // Looking at the post counts as seeing who is interested
      axios.post('/api/notifications/seen', { kind: 'interested' }, { headers: authHeaders() }).finally(() => onChanged?.());
      onOpenPost?.({ id: item.postId, category: item.category });
    } else if (item.type === 'reminder' || item.type === 'plan_changed') {
      if (item.postId) onOpenPost?.({ id: item.postId, category: item.category });
      else onOpenPlans?.();
    } else if (item.type === 'campus_event' || item.type === 'calendar_connected') {
      onOpenUniversity?.();
    } else if (item.postId) {
      onOpenPost?.({ id: item.postId, category: item.category });
    } else {
      onOpenConnections?.();
    }
  };

  const anyUnread = items?.some((i) => i.unread);

  return (
    <div className="mx-auto max-w-3xl p-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-heading text-ink">Notifications</h1>
          <p className="text-base text-muted">Messages, connection requests, interest in your posts and things that fit your skills.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            aria-expanded={showSettings}
            className={`flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ring-1 ring-line ${showSettings ? 'bg-soft text-ink' : 'text-ink hover:bg-soft'}`}
          >
            <Settings {...ICON} size={16} />
            Settings
          </button>
          <button
            type="button"
            onClick={markAllRead}
            disabled={marking || !anyUnread}
            className="min-h-9 rounded-lg px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            {marking ? 'Marking…' : 'Mark all as read'}
          </button>
        </div>
      </div>

      {/* What you're told about: the same switches as Settings > Notifications */}
      {showSettings && (
        <section aria-label="Notification settings" className="mb-6">
          <p className="mb-2 text-sm text-muted">Choose what you’re told about. Switched-off kinds aren’t sent at all.</p>
          <NotificationSettings onUnauthorized={onUnauthorized} />
        </section>
      )}

      {items === null && !error && <p className="text-base text-muted">Loading notifications…</p>}

      {error && (
        <div className="rounded-2xl bg-surface p-4 ring-1 ring-line">
          <p className="text-sm text-danger">{error}</p>
          <button
            type="button"
            onClick={load}
            className="mt-2 rounded-lg px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft"
          >
            Try again
          </button>
        </div>
      )}

      {items?.length === 0 && !error && (
        <p className="rounded-2xl bg-surface p-6 text-center text-base text-muted ring-1 ring-line">
          Nothing here yet. When someone messages you, wants to connect, or is interested in your post, it shows up here.
        </p>
      )}

      {items?.length > 0 && (
        <ul className="space-y-2">
          {items.map((item) => {
            const { title, detail } = describe(item);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => open(item)}
                  className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left ring-1 ring-line hover:bg-soft ${
                    item.unread ? 'bg-surface' : 'bg-page opacity-80'
                  }`}
                >
                  <Avatar src={item.avatar} name={item.name || 'Groupites'} className="h-10 w-10 shrink-0 text-sm" />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-base text-ink ${item.unread ? 'font-semibold' : ''}`}>{title}</span>
                    {detail && <span className="block truncate text-sm text-muted">{detail}</span>}
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-xs text-muted">{timeAgo(item.createdAt)}</span>
                    {item.unread && <span aria-label="unread" className="h-2.5 w-2.5 rounded-full bg-accent" />}
                  </span>
                </button>
                {item.type === 'reminder' && item.planId && (
                  <div className="mt-1 pl-14 text-sm">
                    {stopped[item.planId] ? (
                      <span className="text-muted">No more reminders for this. You’re still going.</span>
                    ) : (
                      <button type="button" onClick={() => stop(item.planId)} className="min-h-8 font-medium text-link hover:underline">
                        Stop reminding me about this
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

