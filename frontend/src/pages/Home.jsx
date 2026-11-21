import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Inbox, LayoutGrid, MapPin, MessageCircle, Plus, Sparkles, Star } from 'lucide-react';
import { FEED_CATEGORIES, getFeedCategory } from '../data/taxonomy';
import { authHeaders } from '../utils/auth';
import { timeAgo } from '../utils/time';
import Avatar from '../components/Avatar';
import { EmptyState, LoadError, Loading } from '../components/PageStates';
import { ICON } from '../components/icons';

// Lazy-loaded: the map library is only downloaded for logged-in people who reach this page
const NearbyMap = lazy(() => import('../components/NearbyMap'));

const STEPS = [
  {
    icon: Sparkles,
    title: 'Add your skills & interests',
    text: 'Tell people what you do and what you love. Your cards are picked from these.',
  },
  {
    icon: LayoutGrid,
    title: 'Pick a card',
    text: 'Each card is a topic like Tech or Music, with posts from people near you or online.',
  },
  {
    icon: MessageCircle,
    title: 'Post and chat',
    text: 'Share a project or a plan, react and comment, and message the people who want in.',
  },
];

const quickLinkClass =
  'flex items-center gap-2 rounded-lg bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-soft';

// Logged out: what Groupites is, how it works, and a peek at the cards
function Landing({ onSignUp, onLogin }) {
  return (
    <>
      <section className="rounded-2xl bg-primary px-6 py-12 text-center sm:px-10">
        <h1 className="text-on-primary">Find people who share your interests</h1>
        <p className="mx-auto mt-3 max-w-xl text-on-primary/80">
          Groupites connects you with people nearby or online who want to build, play, learn and make things
          together.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={onSignUp}
            className="rounded-lg bg-surface px-5 py-2.5 text-sm font-medium text-ink hover:bg-soft"
          >
            Sign up
          </button>
          <button
            type="button"
            onClick={onLogin}
            className="rounded-lg px-5 py-2.5 text-sm font-medium text-on-primary ring-1 ring-on-primary/40 hover:bg-on-primary/10"
          >
            Log in
          </button>
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-h3 text-ink">How it works</h2>
        <ol className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="rounded-2xl border border-line bg-surface p-6">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-soft text-primary">
                <Icon {...ICON} />
              </span>
              <p className="mt-4 text-xs text-muted">Step {i + 1}</p>
              <h3 className="text-ink">{title}</h3>
              <p className="mt-1 text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-12">
        <h2 className="text-h3 text-ink">Cards to explore</h2>
        <p className="mt-1 text-muted">
          {FEED_CATEGORIES.length} cards, from {FEED_CATEGORIES[0].name} to{' '}
          {FEED_CATEGORIES[FEED_CATEGORIES.length - 1].name}.
        </p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {FEED_CATEGORIES.map(({ name, icon: Icon }) => (
            <li
              key={name}
              className="flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-sm text-ink ring-1 ring-line"
            >
              <Icon {...ICON} size={16} className="text-primary" />
              {name}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// My own posts, open and closed, newest first, a few at a time (backend/routes/myPosts.js).
// Each one opens in its card's feed. onRetry: also called on "Try again" (the greeting reloads too).
function MyPosts({ onOpenCards, onOpenPost, onUnauthorized, onRetry }) {
  const [posts, setPosts] = useState(null); // null until loaded
  const [nextCursor, setNextCursor] = useState(null); // where "Show more" carries on from
  const [activity, setActivity] = useState({}); // reaction and comment counts by post id
  const [loadError, setLoadError] = useState(null); // the first page failed (an axios error)
  const [attempt, setAttempt] = useState(0); // "Try again" bumps this to load again
  const [moreError, setMoreError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);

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

  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-h3 text-ink">My Posts</h2>
        <button
          type="button"
          onClick={onOpenCards}
          className="flex items-center gap-1 text-sm font-medium text-link hover:text-link-hover"
        >
          <Plus {...ICON} size={16} />
          New post
        </button>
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
          action={{ label: 'Browse cards', onClick: onOpenCards }}
        >
          Pick a card to share what you're working on or find people to join you.
        </EmptyState>
      )}

      {posts?.length > 0 && (
        <ul className="mt-4 space-y-3">
          {posts.map((post) => {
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

// Logged in: a greeting with shortcuts, my posts, then a map of posts nearby
function Dashboard({ onOpenCards, onOpenMessages, onOpenInterests, onOpenPost, onEditProfile, onUnauthorized }) {
  const [me, setMe] = useState(null); // null until loaded; {} if it couldn't load
  const [meAttempt, setMeAttempt] = useState(0); // bumped to load the greeting again

  // The server was down when the page opened: when someone presses "Try again" below,
  // load the greeting again too, so it doesn't stay "Welcome back ?"
  const meFailed = me !== null && !me.id;
  const retryGreeting = useCallback(() => {
    if (meFailed) setMeAttempt((n) => n + 1);
  }, [meFailed]);

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/users/me', { headers: authHeaders() })
      .then((res) => {
        if (!cancelled) setMe(res.data);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setMe({}); // the greeting works without a name
      });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized, meAttempt]);

  const firstName = me?.name?.trim().split(/\s+/)[0];
  const place = me ? [me.city, me.state].filter(Boolean).join(', ') : '';

  return (
    <>
      <section className="rounded-2xl bg-primary px-6 py-8 sm:px-10">
        <div className="flex items-center gap-4">
          <div className="rounded-full ring-4 ring-on-primary/30">
            {me ? (
              <Avatar src={me.avatar} name={me.name} className="h-16 w-16 text-2xl" />
            ) : (
              <div className="h-16 w-16 rounded-full bg-soft" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 text-on-primary">
            <h1 className="break-words">{firstName ? `Welcome back, ${firstName}` : 'Welcome back'}</h1>
            {place && (
              <p className="mt-1 flex items-center gap-1 text-xs text-on-primary/80">
                <MapPin {...ICON} size={16} />
                {place}
              </p>
            )}
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={onOpenCards} className={quickLinkClass}>
            <LayoutGrid {...ICON} size={18} />
            Browse cards
          </button>
          <button type="button" onClick={onOpenMessages} className={quickLinkClass}>
            <MessageCircle {...ICON} size={18} />
            Messages
          </button>
          <button type="button" onClick={onOpenInterests} className={quickLinkClass}>
            <Sparkles {...ICON} size={18} />
            Skills &amp; interests
          </button>
        </div>
      </section>

      <MyPosts
        onOpenCards={onOpenCards}
        onOpenPost={onOpenPost}
        onUnauthorized={onUnauthorized}
        onRetry={retryGreeting}
      />

      <section className="mt-10">
        <h2 className="text-h3 text-ink">Happening near you</h2>
        <Suspense fallback={<Loading label="Loading the map…" />}>
          <NearbyMap
            onOpenPost={onOpenPost}
            onOpenCards={onOpenCards}
            onEditProfile={onEditProfile}
            onUnauthorized={onUnauthorized}
            onRetry={retryGreeting}
          />
        </Suspense>
      </section>
    </>
  );
}

// The main page: a landing page when logged out, a personal home page when logged in
export default function Home({ isLoggedIn, onSignUp, onLogin, ...dashboardProps }) {
  return (
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        {isLoggedIn ? <Dashboard {...dashboardProps} /> : <Landing onSignUp={onSignUp} onLogin={onLogin} />}
      </div>
    </div>
  );
}
