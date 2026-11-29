import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Check, ShieldCheck, X } from 'lucide-react';
import { authHeaders } from '../utils/auth';
import { timeAgo } from '../utils/time';
import { ICON } from '../components/icons';
import VerifiedBadge from '../components/VerifiedBadge';
import AdminCalendars from '../components/AdminCalendars';
import AdminFeedback from '../components/AdminFeedback';
import AdminUsers from '../components/AdminUsers';
import AdminAiStatus from '../components/AdminAiStatus';

const TABS = [
  { value: 'pending', label: 'Waiting for review' },
  { value: 'rejected', label: 'Rejected' },
];

// Admins only (our team's accounts): posts content moderation held back, with Approve / Reject.
// Rejected posts can still be approved later if one was a mistake.
export default function Admin({ onUnauthorized }) {
  const [tab, setTab] = useState('pending');
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // id being approved / rejected
  const [notice, setNotice] = useState('');

  const load = useCallback(
    (status) =>
      axios
        .get('/api/admin/posts', { params: { status }, headers: authHeaders() })
        .then((res) => setPosts(res.data.posts))
        .catch((err) => {
          if (err.response?.status === 401) return onUnauthorized?.();
          setError(err.response?.status === 403 ? 'Only admins can open this page.' : 'Could not load posts to review.');
        }),
    [onUnauthorized]
  );

  useEffect(() => {
    load(tab);
  }, [tab, load]);

  const decide = async (post, action) => {
    let reason;
    if (action === 'reject') {
      // A short note for the author is optional
      reason = window.prompt('Why is it rejected? (optional, the author sees this)', '') ?? undefined;
      if (reason === undefined) return; // cancelled
    }
    setBusy(post.id);
    setNotice('');
    try {
      const res = await axios.post(`/api/admin/posts/${post.id}/${action}`, action === 'reject' ? { reason } : {}, { headers: authHeaders() });
      setPosts((list) => list.filter((p) => p.id !== post.id));
      setNotice(res.data.message);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setNotice(err.response?.data?.message || 'That did not work. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <h1 className="flex items-center gap-3 text-ink">
          <ShieldCheck {...ICON} size={28} />
          Admin
        </h1>
        <p className="mt-1 text-muted">
          Posts held back by content moderation: the automatic check didn&apos;t finish, or pictures need a look. Approve to publish,
          reject to keep hidden.
        </p>

        <div className="mt-6 flex gap-1" role="group" aria-label="Which posts">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => {
                if (t.value === tab) return;
                setPosts(null); // show Loading while the other list comes in
                setError('');
                setNotice('');
                setTab(t.value);
              }}
              aria-pressed={tab === t.value}
              className={
                tab === t.value
                  ? 'rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-on-primary'
                  : 'rounded-full bg-surface px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft'
              }
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-4" aria-live="polite">
          {notice && <p className="text-sm text-primary">{notice}</p>}
          {error && <p className="text-sm text-danger">{error}</p>}
          {!posts && !error && <p className="text-sm text-muted">Loading…</p>}
          {posts?.length === 0 && (
            <p className="rounded-2xl bg-surface p-6 text-sm text-muted ring-1 ring-line">
              {tab === 'pending' ? 'Nothing waiting for review. All caught up!' : 'No rejected posts.'}
            </p>
          )}
        </div>

        <ul className="mt-4 space-y-4">
          {(posts || []).map((p) => (
            <li key={p.id} className="rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-line">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="rounded-full bg-soft px-2 py-0.5 font-medium text-on-soft">{p.category}</span>
                <span className="font-medium text-ink">{p.author?.name || 'Deleted user'}</span>
                {p.author && <VerifiedBadge verified={p.author.verified} compact />}
                {p.author?.email && <span>{p.author.email}</span>}
                <span>{timeAgo(p.createdAt)}</span>
              </div>
              {p.reason && <p className="mt-2 text-xs font-medium text-danger">Held because: {p.reason}</p>}
              {p.text ? (
                <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">{p.text}</p>
              ) : (
                <p className="mt-2 text-sm italic text-muted">No text</p>
              )}
              {p.images?.length > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {p.images.map((src, i) => (
                    <img key={src.slice(-40) + i} src={src} alt={`Picture ${i + 1}`} className="aspect-square w-full rounded-lg object-cover ring-1 ring-line" />
                  ))}
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => decide(p, 'approve')}
                  disabled={busy === p.id}
                  className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
                >
                  <Check {...ICON} size={16} />
                  Approve
                </button>
                {tab === 'pending' && (
                  <button
                    type="button"
                    onClick={() => decide(p, 'reject')}
                    disabled={busy === p.id}
                    className="flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium text-danger ring-1 ring-line hover:bg-soft disabled:opacity-50"
                  >
                    <X {...ICON} size={16} />
                    Reject
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>

        <AdminAiStatus onUnauthorized={onUnauthorized} />
        <AdminFeedback onUnauthorized={onUnauthorized} />
        <AdminCalendars onUnauthorized={onUnauthorized} />
        <AdminUsers onUnauthorized={onUnauthorized} />
      </div>
    </div>
  );
}
