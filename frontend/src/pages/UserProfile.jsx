import { useEffect, useState } from 'react';
import axios from 'axios';
import { authHeaders } from '../utils/auth';

function Chips({ title, items, chipClass }) {
  if (!items?.length) return null;
  return (
    <div className="mt-6">
      <h2 className="text-h3 text-ink">{title}</h2>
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
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl">
        <button
          type="button"
          onClick={onBack}
          className="text-sm text-muted hover:text-ink"
        >
          ← Back to feed
        </button>

        <div className="mt-4 rounded-2xl bg-surface p-8 shadow-sm ring-1 ring-line">
          {error && <p className="text-sm text-red-600">{error}</p>}
          {!user && !error && <p className="text-sm text-muted">Loading profile…</p>}
          {user && (
            <>
              <h1 className="text-ink">
                {user.name || 'Unnamed user'}
              </h1>
              {place && <p className="mt-1 text-base text-muted">📍 {place}</p>}
              {user.bio && (
                <p className="mt-4 whitespace-pre-wrap text-ink">{user.bio}</p>
              )}
              <Chips
                title="Skills"
                items={user.skills}
                chipClass="bg-soft text-on-soft"
              />
              <Chips
                title="Interests"
                items={user.interests}
                chipClass="bg-surface text-ink ring-1 ring-line"
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
