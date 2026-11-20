import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { ArrowLeft, CircleCheck, Globe } from 'lucide-react';
import { authHeaders, getCurrentUserId } from '../utils/auth';
import { PostCard } from './Feed';
import { ICON } from '../components/icons';
import { LoadError, Loading } from '../components/PageStates';

// Lazy-loaded: the map library only downloads when a post page opens
const PostMap = lazy(() => import('../components/PostMap'));

// One post on its own page (/posts/:id): the post with its comments open, its Interested
// button and group chat, and a map pin at the author's city. App.jsx renders it with
// key={postId}, so state starts fresh per post.
// backLabel: what the Back link says when it doesn't go to the post's card feed
export default function PostPage({ postId, backLabel, onBack, onBrowseCards, onOpenProfile, onMessage, onUnauthorized }) {
  // loading | ready | missing (deleted, blocked or a wrong link) | deleted (by me, just now) | error
  const [status, setStatus] = useState('loading');
  const [loadError, setLoadError] = useState(null); // the axios error behind status 'error'
  const [attempt, setAttempt] = useState(0); // "Try again" bumps this to load again
  const [post, setPost] = useState(null);
  const [activity, setActivity] = useState(null);
  const [liked, setLiked] = useState(null); // null until my likes load
  const [likeError, setLikeError] = useState('');
  const likeBusy = useRef(false);
  const me = getCurrentUserId();
  // Stable on purpose: the comments reload whenever this changes (see PostActivity.jsx)
  const changeActivity = useCallback((_id, changes) => setActivity((prev) => ({ ...prev, ...changes })), []);

  useEffect(() => {
    let cancelled = false;
    const options = { headers: authHeaders() };
    axios
      .get(`/api/posts/${postId}`, options)
      .then((res) => {
        if (cancelled) return;
        setPost(res.data);
        setStatus('ready');
        // The extras: the page still shows if these fail
        axios
          .get('/api/posts/activity', { params: { ids: postId }, ...options })
          .then((a) => !cancelled && setActivity(a.data[postId] || null))
          .catch(() => {});
        if (res.data.author && res.data.author.id !== me) {
          axios
            .get('/api/likes', options)
            .then((l) => !cancelled && setLiked(l.data.includes(res.data.author.id)))
            .catch(() => {});
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setLoadError(err);
        setStatus(err.response?.status === 404 ? 'missing' : 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [postId, me, onUnauthorized, attempt]);

  const toggleLike = async (_postId, userId) => {
    if (likeBusy.current || liked === null) return; // ignore double clicks until the server answers
    likeBusy.current = true;
    const wasLiked = liked;
    setLiked(!wasLiked); // show it straight away, undo if the server says no
    setLikeError('');
    try {
      if (wasLiked) await axios.delete(`/api/likes/${userId}`, { headers: authHeaders() });
      else await axios.post(`/api/likes/${userId}`, null, { headers: authHeaders() });
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setLiked(wasLiked);
      setLikeError(err.response?.data?.message || `Could not ${wasLiked ? 'unlike' : 'like'}. Please try again.`);
    } finally {
      likeBusy.current = false;
    }
  };

  const place = post?.author ? [post.author.city, post.author.state].filter(Boolean).join(', ') : '';
  const backButton = (
    <button
      type="button"
      onClick={() => onBack(post)}
      className="flex items-center gap-1.5 text-sm text-muted hover:text-ink"
    >
      <ArrowLeft {...ICON} size={18} />
      {backLabel || (post ? `Back to ${post.category}` : 'All cards')}
    </button>
  );

  // Gone: deleted, blocked, or a wrong link. One message for all, so a block isn't revealed.
  if (status === 'missing' || status === 'deleted') {
    return (
      <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl">
          {backButton}
          <div className="mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm ring-1 ring-line">
            <h1 className="text-h3 text-ink">
              {status === 'deleted' ? 'You deleted this post' : 'This post isn’t available'}
            </h1>
            <p className="mt-2 text-muted">
              {status === 'deleted'
                ? 'It’s gone for everyone, along with its comments and reactions.'
                : 'It may have been deleted, or the link is wrong.'}
            </p>
            <button
              type="button"
              onClick={onBrowseCards}
              className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover"
            >
              Browse cards
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl">
        {backButton}
        {status === 'loading' && <Loading label="Loading post…" />}
        {status === 'error' && (
          <LoadError
            error={loadError}
            what="this post"
            onRetry={() => {
              setStatus('loading');
              setAttempt((n) => n + 1);
            }}
          />
        )}

        {status === 'ready' && (
          <>
            {post.closed && (
              <div className="mt-4 flex items-start gap-2 rounded-2xl bg-soft px-4 py-3 text-on-soft">
                <CircleCheck {...ICON} size={20} className="mt-0.5 shrink-0" />
                <p>
                  <span className="font-medium">This post is closed.</span> The author found their people or the
                  event is over, so it&apos;s no longer taking new members.
                </p>
              </div>
            )}

            <div className="mt-4">
              <PostCard
                post={post}
                isMine={post.author?.id === me}
                liked={liked}
                likeError={likeError}
                onToggleLike={toggleLike}
                activity={activity}
                onActivityChange={changeActivity}
                commentsOpen
                onOpenProfile={onOpenProfile}
                onMessage={onMessage}
                // An edit's answer has no place: keep the pin, unless the post went online
                onUpdated={(updated) =>
                  setPost((prev) => ({ ...prev, ...updated, place: updated.mode === 'online' ? null : prev.place }))
                }
                onDeleted={() => setStatus('deleted')}
                onUnauthorized={onUnauthorized}
              />
            </div>

            <section className="mt-8">
              <h2 className="text-h3 text-ink">Where</h2>
              {post.place ? (
                <>
                  <p className="mt-1 text-muted">
                    {place || 'The author’s city'}. The pin marks the city, not an exact address.
                  </p>
                  <div className="mt-3">
                    <Suspense fallback={<Loading label="Loading the map…" className="" />}>
                      <PostMap place={post.place} label={place || 'Author’s city'} />
                    </Suspense>
                  </div>
                </>
              ) : (
                <p className="mt-1 flex items-center gap-1.5 text-muted">
                  {post.mode === 'online' && <Globe {...ICON} size={18} />}
                  {post.mode === 'online'
                    ? 'This post is online, so there’s no place to show on a map.'
                    : 'The author hasn’t set a city, so there’s no place to show on a map.'}
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
