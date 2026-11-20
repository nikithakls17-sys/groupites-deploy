import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { getSocket } from '../services/socket';
import { authHeaders } from './auth';

const NONE = { messages: 0, matches: 0, interested: 0 };

// Unread counts for the side-menu badges. They update live (socket events)
// and clear when the page they point to is opened.
// Returns { messages, matches, interested, refresh }: refresh re-reads the counts (e.g. after "Mark all as read").
export default function useNotifications({ isLoggedIn, page, chatUserId }) {
  const [counts, setCounts] = useState(NONE);
  const view = useRef({ page, chatUserId }); // what I'm looking at right now, for the socket handlers

  useEffect(() => {
    view.current = { page, chatUserId };
  }, [page, chatUserId]);

  const refresh = useCallback(async () => {
    try {
      const res = await axios.get('/api/notifications', { headers: authHeaders() });
      setCounts({ ...NONE, ...res.data });
    } catch {
      // badges are a nicety, so a failed refresh is ignored
    }
  }, []);

  const markMatchesSeen = useCallback(async () => {
    try {
      await axios.post('/api/notifications/seen', { kind: 'matches' }, { headers: authHeaders() });
    } catch {
      // ignored
    }
  }, []);

  const markChatRead = useCallback(async (userId) => {
    try {
      await axios.post(`/api/messages/${userId}/read`, null, { headers: authHeaders() });
    } catch {
      // ignored
    }
  }, []);

  // Live updates: a new message, someone liked me, or someone is interested in my post
  useEffect(() => {
    if (!isLoggedIn) return;
    refresh();
    const socket = getSocket();
    if (!socket) return;

    const onMessage = async (msg) => {
      // a message from the person whose chat is open is read straight away
      const { page: p, chatUserId: open } = view.current;
      if (p === 'messages' && open && String(msg.sender) === open) await markChatRead(open);
      refresh();
    };
    const onNotify = async () => {
      if (view.current.page === 'matches') await markMatchesSeen(); // already looking at it
      refresh();
    };

    socket.on('message:new', onMessage);
    socket.on('notify', onNotify);
    socket.on('connect', refresh); // catch up after a dropped connection
    return () => {
      socket.off('message:new', onMessage);
      socket.off('notify', onNotify);
      socket.off('connect', refresh);
    };
  }, [isLoggedIn, refresh, markChatRead, markMatchesSeen]);

  // Opening Matches clears its badge
  useEffect(() => {
    if (!isLoggedIn || page !== 'matches') return;
    markMatchesSeen().then(refresh);
  }, [isLoggedIn, page, markMatchesSeen, refresh]);

  // Opening a chat marks its messages read
  useEffect(() => {
    if (!isLoggedIn || page !== 'messages' || !chatUserId) return;
    markChatRead(chatUserId).then(refresh);
  }, [isLoggedIn, page, chatUserId, markChatRead, refresh]);

  return { ...(isLoggedIn ? counts : NONE), refresh };
}

