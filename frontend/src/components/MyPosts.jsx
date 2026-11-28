import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Inbox, Plus, Star } from 'lucide-react';
import { getFeedCategory } from '../data/taxonomy';
import { authHeaders } from '../utils/auth';
import { timeAgo } from '../utils/time';
import { EmptyState, LoadError, Loading } from './PageStates';
import { ICON } from './icons';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// My own posts from every card, open and closed, newest first, a few at a time
// (backend/routes/myPosts.js), with Closed / Waiting for review / Not approved labels.
// Shown by the "My posts" button on the Cards page. onNewPost: where "New post" goes.
export default function MyPosts({ onNewPost, onOpenPost, onUnauthorized, onRetry }) {
  const [posts, setPosts] = useState(null); // null until loaded
  const [nextCursor, setNextCursor] = useState(null); // where "Show more" carries on from
  const [activity, setActivity] = useState({}); // reaction and comment counts by post id
  const [loadError, setLoadError] = useState(null); // the first page failed (an axios error)
  const [attempt, setAttempt] = useState(0); // "Try again" bumps this to load again
  const [moreError, setMoreError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [archive, setArchive] = useState(false); // Archive = my closed posts; otherwise the open ones

  // The counts are extra: if they fail, the posts still show without them
  const loadActivity = useCallback((page, isCancelled = () => false) => {
    if (page.length === 0) return;
    axios
      .get('/api/posts/activity', { params: { ids: page.map((p) => p.id).join(',') }, headers: authHeaders() })
      .then((res) => {
        if (!isCancelled()) setActivity((prev) => ({ ...prev, ...res.data }));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/posts/mine', { headers: authHeaders() })
      .then((res) => {
        if (cancelled) return;
        setPosts(res.data.posts);
        setNextCursor(res.data.nextCursor);
        loadActivity(res.data.posts, () => cancelled);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setLoadError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized, loadActivity, attempt]);

  const showMore = async () => {
    if (loadingMore || !nextCursor) return;
    setLoadingMore(true);
    setMoreError('');
    try {
      const res = await axios.get('/api/posts/mine', { params: { cursor: nextCursor }, headers: authHeaders() });
      setPosts((prev) => [...prev, ...res.data.posts.filter((p) => !prev.some((shown) => shown.id === p.id))]);
      setNextCursor(res.data.nextCursor);
      loadActivity(res.data.posts);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setMoreError('Could not load more of your posts. Please try again.');
    } finally {
      setLoadingMore(false);
    }
  };

  const shown = posts?.filter((p) => Boolean(p.closed) === archive) ?? null;

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-h3 text-ink">My posts</h2>
        <button
          type="button"
          onClick={onNewPost}
          className="flex items-center gap-1 text-sm font-medium text-link hover:text-link-hover"
        >
          <Plus {...ICON} size={16} />
          New post
        </button>
      </div>

      <div role="group" aria-label="Open or archived posts" className="mt-3 flex gap-2">
        {[
          [false, 'Open'],
          [true, 'Archive'],
        ].map(([value, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={archive === value}
            onClick={() => setArchive(value)}
            className={
              archive === value
                ? 'min-h-9 rounded-full bg-accent px-3 py-1.5 text-sm font-medium text-on-accent'
                : 'min-h-9 rounded-full bg-surface px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft'
            }
          >
            {label}
          </button>
        ))}
      </div>

      {posts === null && !loadError && <Loading label="Loading your posts…" />}
      {loadError && (
        <LoadError
          error={loadError}
          what="your posts"
          onRetry={() => {
            setLoadError(null);
            setAttempt((n) => n + 1);
            onRetry?.();
          }}
        />
      )}

      {posts?.length === 0 && (
        <EmptyState
          icon={Inbox}
          title="You haven't posted anything yet"
          action={{ label: 'Pick a card', onClick: onNewPost }}
        >
          Pick a card to share what you're working on or find people to join you.
        </EmptyState>
      )}

      {posts?.length > 0 && shown.length === 0 && (
        <p className="mt-4 text-sm text-muted">{archive ? 'No closed posts yet. Posts you close move here.' : 'No open posts right now.'}</p>
      )}

      {shown?.length > 0 && (
        <ul className="mt-4 space-y-3">
          {shown.map((post) => {
            const CardIcon = getFeedCategory(post.category)?.icon || Star;
            const counts = activity[post.id];
            const reactions = counts ? Object.values(counts.reactions).reduce((sum, n) => sum + n, 0) : 0;
            return (
              <li key={post.id}>
                <button
                  type="button"
                  onClick={() => onOpenPost(post)}
                  className="flex w-full items-start gap-4 rounded-2xl bg-surface p-4 text-left shadow-sm ring-1 ring-line hover:ring-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {post.picture ? (
                    <img src={post.picture} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                  ) : (
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-soft text-primary">
                      <CardIcon {...ICON} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted">
                      <span className="font-medium text-ink">{post.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{post.mode === 'online' ? 'Online' : 'In Person'}</span>
                      {post.closed && (
                        <span className="whitespace-nowrap rounded-full bg-soft px-2 py-0.5 font-medium text-on-soft">Closed</span>
                      )}
                      {/* Content moderation: only the author sees these */}
                      {post.status === 'pending' && (
                        <span className="whitespace-nowrap rounded-full bg-accent px-2 py-0.5 font-medium text-on-accent">Waiting for review</span>
                      )}
                      {post.status === 'rejected' && (
                        <span className="whitespace-nowrap rounded-full bg-danger-soft px-2 py-0.5 font-medium text-danger">Not approved</span>
                      )}
                    </span>
                    <span className="mt-1 line-clamp-2 break-words text-ink">{post.snippet || 'Shared a picture'}</span>
                    <span className="mt-1 block text-xs text-muted">
                      {timeAgo(post.createdAt)}
                      {reactions > 0 && ` · ${plural(reactions, 'reaction')}`}
                      {counts?.comments > 0 && ` · ${plural(counts.comments, 'comment')}`}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {moreError && <p className="mt-4 text-sm text-danger">{moreError}</p>}
      {posts?.length > 0 && nextCursor && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={showMore}
            disabled={loadingMore}
            className="rounded-lg border border-line bg-surface px-5 py-2 text-sm font-medium text-ink hover:bg-soft disabled:opacity-50"
          >
            {loadingMore ? 'Loading…' : 'Show more'}
          </button>
        </div>
      )}
    </section>
  );
}
