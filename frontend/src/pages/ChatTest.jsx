import { useEffect, useState } from 'react';
import axios from 'axios';
import ChatWindow from '../components/ChatWindow';
import { authHeaders } from '../utils/auth';

// TEMPORARY: lets us view ChatWindow at /chat/:userId before Raja's Messages page exists.
// Raja's page should open ChatWindow the same way: <ChatWindow key={id} otherUser={{ id, name }} />
export default function ChatTest({ userId, onUnauthorized }) {
  const [name, setName] = useState('');

  // Look up the other user's name; fall back to a placeholder for fake ids
  useEffect(() => {
    let cancelled = false;
    axios
      .get(`/api/users/${userId}`, { headers: authHeaders() })
      .then((res) => {
        if (!cancelled) setName(res.data.name || 'Unnamed user');
      })
      .catch(() => {
        if (!cancelled) setName('Test User');
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6 lg:px-8 dark:bg-gray-950">
      <div className="mx-auto max-w-2xl">
        {name ? (
          <ChatWindow key={userId} otherUser={{ id: userId, name }} onUnauthorized={onUnauthorized} />
        ) : (
          <p className="text-sm text-gray-500 dark:text-gray-400">Loading chat…</p>
        )}
      </div>
    </div>
  );
}
