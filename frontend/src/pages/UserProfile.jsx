import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { authHeaders, getCurrentUserId } from '../utils/auth';
import Avatar from '../components/Avatar';
import StickFigure from '../components/StickFigure';
import Certifications from '../components/Certifications';
import ConnectButton from '../components/ConnectButton';
import SafetyActions from '../components/SafetyActions';
import TagChips from '../components/TagChips';
import VerifiedBadge from '../components/VerifiedBadge';
import { ArrowLeft, GraduationCap, MapPin, MessageCircle } from 'lucide-react';
import { ICON } from '../components/icons';
import { safePerson } from '../utils/safeData';

// View of another member's profile, opened from a feed post or a search result,
// with Message and Connect buttons. App.jsx renders it with key={userId}, so state starts fresh per user.
export default function UserProfile({ userId, onBack, backLabel = 'Back to feed', onMessage, onUnauthorized }) {
  const [user, setUser] = useState(null);
  const [error, setError] = useState('');
  const isMe = userId === getCurrentUserId();
  useEffect(() => {
    let cancelled = false;
    axios
      .get(`/api/users/${userId}`, { headers: authHeaders() })
      .then((res) => {
        if (!cancelled) setUser(safePerson(res.data));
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
          {backLabel}
        </button>

        <div className="mt-4 rounded-2xl bg-surface p-8 shadow-sm ring-1 ring-line">
          {error && <p className="text-sm text-danger">{error}</p>}
          {!user && !error && <p className="text-base text-muted">Loading profile…</p>}
          {user && (
            <>
              <div className="flex items-center gap-4">
                <Avatar src={user.avatar} name={user.name} />
                <StickFigure figure={user.figure} size={80} title={`${user.name || 'Their'} character`} className="shrink-0" />
                <div>
                  <h1 className="text-ink">{user.name || 'Unnamed user'}</h1>
                  <VerifiedBadge verified={user.verified} demo={user.demo} showUnverified className="mt-1" />
                  {place && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-muted">
                      <MapPin {...ICON} size={16} />
                      {place}
                    </p>
                  )}
                  {user.university && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-muted">
                      <GraduationCap {...ICON} size={16} />
                      {user.university}
                    </p>
                  )}
                </div>
              </div>
              {!isMe && user.blockedByMe && (
                <p className="mt-5 rounded-lg bg-soft px-3 py-2 text-sm text-ink">
                  You blocked {user.name || 'this person'}. Unblock them to message or connect again.
                </p>
              )}
              {!isMe && user.demo && (
                <p className="mt-5 rounded-lg bg-soft px-3 py-2 text-sm text-ink">This is an example account that shows how Groupites looks. It can’t get messages or connection requests.</p>
              )}
              {!isMe && !user.blockedByMe && !user.demo && (
                <div className="mt-5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onMessage?.({ id: userId, name: user.name })}
                    className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary-hover"
                  >
                    <MessageCircle {...ICON} />
                    Message
                  </button>
                  <ConnectButton userId={userId} onUnauthorized={onUnauthorized} />
                </div>
              )}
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
              {!isMe && (
                <SafetyActions
                  userId={userId}
                  name={user.name}
                  blocked={Boolean(user.blockedByMe)}
                  onBlockedChange={(blockedByMe) => setUser((prev) => ({ ...prev, blockedByMe }))}
                  onUnauthorized={onUnauthorized}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
