import { useEffect, useState } from 'react';
import axios from 'axios';
import { authHeaders } from '../utils/auth';

function Chips({ title, items, chipClass }) {
  if (!items?.length) return null;
  return (
    <div className="mt-6">
      <h2 className="text-sm font-medium text-gray-700 dark:text-gray-300">{title}</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        {items.map((item) => (
          <span key={item} className={`rounded-full px-3 py-1 text-xs font-medium ${chipClass}`}>
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

// Read-only view of another member's profile, opened from a feed post.
// App.jsx renders it with key={userId}, so state starts fresh per user.
export default function UserProfile({ userId, onBack, onUnauthorized }) {
  const [user, setUser] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    axios
      .get(`/api/users/${userId}`, { headers: authHeaders() })
      .then((res) => {
        if (!cancelled) setUser(res.data);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setError(err.response?.status === 404 ? 'This user no longer exists.' : 'Could not load this profile.');
      });
    return () => {
      cancelled = true;
    };
  }, [userId, onUnauthorized]);

  const place = user ? [user.city, user.state, user.country].filter(Boolean).join(', ') : '';

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-12 sm:px-6 lg:px-8 dark:bg-gray-950">
      <div className="mx-auto max-w-2xl">
        <button
          type="button"
          onClick={onBack}
          className="text-sm text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
        >
          ← Back to feed
        </button>

        <div className="mt-4 rounded-2xl bg-white p-8 shadow-sm ring-1 ring-gray-200 dark:bg-gray-900 dark:ring-gray-800">
          {error && <p className="text-sm text-red-600">{error}</p>}
          {!user && !error && <p className="text-sm text-gray-500 dark:text-gray-400">Loading profile…</p>}
          {user && (
            <>
              <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">
                {user.name || 'Unnamed user'}
              </h1>
              {place && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">📍 {place}</p>}
              {user.bio && (
                <p className="mt-4 whitespace-pre-wrap text-gray-800 dark:text-gray-200">{user.bio}</p>
              )}
              <Chips
                title="Skills"
                items={user.skills}
                chipClass="bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
              />
              <Chips
                title="Interests"
                items={user.interests}
                chipClass="bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
