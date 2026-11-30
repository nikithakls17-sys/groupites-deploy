import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { X } from 'lucide-react';
import { getSocket } from '../services/socket';
import { authHeaders } from '../utils/auth';
import { ICON } from './icons';
import StickFigure from './StickFigure';
import { describe } from '../pages/Notifications';
import { openNotification } from '../utils/openNotification';
import './NotificationToasts.css';

// Live pop-ups: when a new notification arrives ("Taylor wants to connect", "Avery sent you a
// message"), a small card with the sender's stick figure shows in the corner for 4 seconds.
// Clicking it opens the notification. It reads the same list as the Notifications page, so the
// kinds switched off in Settings never pop up. Nothing pops up for what was already there, while
// the Notifications page is open, or for a message in the chat that's open.
const SHOW_MS = 4000;
const MAX = 3;

export default function NotificationToasts({ page, chatUserId, handlers, onUnauthorized }) {
  const [toasts, setToasts] = useState([]);
  const seen = useRef(null); // ids already in the list (null until the first look)
  const view = useRef({ page, chatUserId });
  useEffect(() => {
    view.current = { page, chatUserId };
  }, [page, chatUserId]);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const check = useCallback(async () => {
    try {
      const res = await axios.get('/api/notifications/recent', { headers: authHeaders() });
      const items = res.data.items || [];
      // A message notification's id stays the same while more arrive: count them in, so each new one pops up
      const key = (i) => (i.type === 'message' ? `${i.id}:${i.count}` : i.id);
      if (!seen.current) {
        seen.current = new Set(items.map(key)); // already there when the page opened: no pop-ups
        return;
      }
      const fresh = items.filter((i) => i.unread && !seen.current.has(key(i)));
      items.forEach((i) => seen.current.add(key(i)));
      const { page: p, chatUserId: open } = view.current;
      const show = fresh.filter((i) => p !== 'notifications' && !(i.type === 'message' && p === 'messages' && String(i.userId) === String(open)));
      if (!show.length) return;
      setToasts((list) => [...show.map((i) => ({ ...i, id: key(i) })), ...list].slice(0, MAX));
      show.forEach((i) => setTimeout(() => dismiss(key(i)), SHOW_MS));
    } catch (err) {
      if (err.response?.status === 401) onUnauthorized?.();
    }
  }, [dismiss, onUnauthorized]);

  useEffect(() => {
    check();
    const socket = getSocket();
    if (!socket) return undefined;
    // Give the server a moment to store the notification before reading the list
    const soon = () => setTimeout(check, 400);
    socket.on('notify', soon);
    socket.on('message:new', soon);
    return () => {
      socket.off('notify', soon);
      socket.off('message:new', soon);
    };
  }, [check]);

  if (!toasts.length) return null;
  return (
    <div className="gp-toasts" role="region" aria-label="New notifications" aria-live="polite">
      {toasts.map((t) => {
        const { title, detail } = describe(t);
        return (
          <div key={t.id} className="gp-toast">
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
              onClick={() => {
                dismiss(t.id);
                openNotification(t, handlers);
              }}
            >
              <span className="flex h-11 w-11 shrink-0 items-end justify-center overflow-hidden rounded-full bg-soft" aria-hidden="true">
                {t.figure ? <StickFigure figure={t.figure} size={40} /> : <span className="mb-2 text-lg font-bold text-on-soft">G</span>}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-ink">{title}</span>
                {detail && <span className="block truncate text-xs text-muted">{detail}</span>}
              </span>
            </button>
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Close" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-soft">
              <X {...ICON} size={14} />
            </button>
            <span className="gp-toast-timer" aria-hidden="true" />
          </div>
        );
      })}
    </div>
  );
}
