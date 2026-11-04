import { useEffect, useState } from 'react';
import axios from 'axios';
import { authHeaders } from '../utils/auth';
import Avatar from '../components/Avatar';
import Certifications from '../components/Certifications';
import TagChips from '../components/TagChips';
import { ArrowLeft, MapPin } from 'lucide-react';
import { ICON } from '../components/icons';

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
          className="flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft {...ICON} size={18} />
          Back to feed
        </button>

        <div className="mt-4 rounded-2xl bg-surface p-8 shadow-sm ring-1 ring-line">
          {error && <p className="text-sm text-danger">{error}</p>}
          {!user && !error && <p className="text-base text-muted">Loading profile…</p>}
          {user && (
            <>
              <div className="flex items-center gap-4">
                <Avatar src={user.avatar} name={user.name} />
                <div>
                  <h1 className="text-ink">{user.name || 'Unnamed user'}</h1>
                  {place && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-muted">
                      <MapPin {...ICON} size={16} />
                      {place}
                    </p>
                  )}
                </div>
              </div>
              {user.bio && (
                <p className="mt-4 whitespace-pre-wrap text-ink">{user.bio}</p>
              )}
              {user.interests?.length > 0 && (
                <div className="mt-6">
                  <h2 className="text-sm font-medium text-ink">Skills &amp; Interests</h2>
                  <div className="mt-2">
                    <TagChips tags={user.interests} />
                  </div>
                </div>
              )}
              <Certifications
                userId={userId}
                onUnauthorized={onUnauthorized}
                className="mt-6 border-t border-line pt-5"
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
