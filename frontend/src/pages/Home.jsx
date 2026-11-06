import { lazy, Suspense, useEffect, useState } from 'react';
import axios from 'axios';
import { ArrowRight, LayoutGrid, MapPin, MessageCircle, Sparkles } from 'lucide-react';
import { FEED_CATEGORIES } from '../data/taxonomy';
import { authHeaders } from '../utils/auth';
import Avatar from '../components/Avatar';
import { CardTile } from './Cards';
import { ICON } from '../components/icons';

// Lazy-loaded: the map library is only downloaded for logged-in people who reach this page
const NearbyMap = lazy(() => import('../components/NearbyMap'));

const MAX_HOME_CARDS = 6; // the rest are on the Cards page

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

// Logged in: a greeting with shortcuts, the user's own cards, then a map of posts nearby
function Dashboard({
  onOpenCards,
  onOpenMessages,
  onOpenInterests,
  onOpenCategory,
  onOpenPost,
  onEditProfile,
  onUnauthorized,
}) {
  const [me, setMe] = useState(null); // null until loaded; {} if it couldn't load
  const [myCards, setMyCards] = useState(null); // card names; null until loaded
  const [cardsError, setCardsError] = useState('');
  const [counts, setCounts] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const options = { headers: authHeaders() };
    Promise.allSettled([
      axios.get('/api/users/me', options),
      axios.get('/api/tags/my-cards', options),
      axios.get('/api/posts/categories', options), // every distance, unlike the Cards page filter
    ]).then(([meRes, cardsRes, countsRes]) => {
      if (cancelled) return;
      const failed = [meRes, cardsRes, countsRes].filter((r) => r.status === 'rejected');
      if (failed.some((r) => r.reason.response?.status === 401)) return onUnauthorized?.();

      setMe(meRes.status === 'fulfilled' ? meRes.value.data : {}); // the greeting works without a name
      if (cardsRes.status === 'fulfilled') setMyCards(cardsRes.value.data.cards);
      else setCardsError('Could not load your cards. Refresh to try again.');
      if (countsRes.status === 'fulfilled') setCounts(countsRes.value.data); // tiles still show without counts
    });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized]);

  const firstName = me?.name?.trim().split(/\s+/)[0];
  const place = me ? [me.city, me.state].filter(Boolean).join(', ') : '';
  const mine = FEED_CATEGORIES.filter((c) => myCards?.includes(c.name));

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

      <section className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-h3 text-ink">My Cards</h2>
          <button
            type="button"
            onClick={onOpenCards}
            className="flex items-center gap-1 text-sm font-medium text-link hover:text-link-hover"
          >
            See all cards
            <ArrowRight {...ICON} size={16} />
          </button>
        </div>

        {cardsError && <p className="mt-4 text-sm text-danger">{cardsError}</p>}
        {myCards === null && !cardsError && <p className="mt-4 text-base text-muted">Loading cards…</p>}

        {myCards !== null && mine.length === 0 && (
          <div className="mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm ring-1 ring-line">
            <p className="font-medium text-ink">Add some skills or interests to see your cards</p>
            <button
              type="button"
              onClick={onOpenInterests}
              className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover"
            >
              Add skills &amp; interests
            </button>
          </div>
        )}

        {mine.length > 0 && (
          <>
            <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {mine.slice(0, MAX_HOME_CARDS).map((cat) => (
                <CardTile key={cat.name} cat={cat} count={counts?.[cat.name]} distance="any" onOpen={onOpenCategory} />
              ))}
            </div>
            {mine.length > MAX_HOME_CARDS && (
              <p className="mt-3 text-xs text-muted">
                Showing {MAX_HOME_CARDS} of your {mine.length} cards. See all of them on the Cards page.
              </p>
            )}
          </>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-h3 text-ink">Happening near you</h2>
        <Suspense fallback={<p className="mt-4 text-base text-muted">Loading the map…</p>}>
          <NearbyMap onOpenPost={onOpenPost} onEditProfile={onEditProfile} onUnauthorized={onUnauthorized} />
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
