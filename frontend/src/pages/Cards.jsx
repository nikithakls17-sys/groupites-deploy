import { useEffect, useState } from 'react';
import axios from 'axios';
import { ChevronUp, Compass, FileText, Sparkles } from 'lucide-react';
import { FEED_CATEGORIES } from '../data/taxonomy';
import { authHeaders } from '../utils/auth';
import DistanceFilter, { NoLocationNotice } from '../components/DistanceFilter';
import { ICON } from '../components/icons';
import MyPosts from '../components/MyPosts';

const buttonClass =
  'flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-soft';

// One card tile. Clicking it opens that category's feed.
function CardTile({ cat, count, distance, onOpen }) {
  const Icon = cat.icon;
  return (
    <button
      type="button"
      onClick={() => onOpen(cat.name)}
      className="flex min-h-44 flex-col justify-between rounded-2xl border border-line bg-surface p-6 text-left transition hover:-translate-y-0.5 hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div>
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-soft text-primary">
          <Icon {...ICON} />
        </span>
        <h2 className="mt-4 text-h3 text-ink">{cat.name}</h2>
        <p className="mt-1 text-muted">{cat.blurb}</p>
      </div>
      <p className="mt-4 text-xs text-muted">
        {count === undefined
          ? ' '
          : `${count} ${count === 1 ? 'post' : 'posts'}${distance === 'any' ? '' : ' near you'}`}
      </p>
    </button>
  );
}

const gridClass = 'mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3';

// Category cards. "My Cards" are the cards the user's skills & interests fall under
// (worked out by the backend); the "Explore more cards" button reveals all the others.
// Each card shows how many posts it has within the chosen distance.
// showMine / onShowMineChange: the "My posts" view (all my posts from every card, in one list,
// instead of the card grid). Kept in App.jsx so Back from a post returns to it.
export default function Cards({ distance, onDistanceChange, onEditInterests, onOpenCategory, onOpenPost, showMine = false, onShowMineChange, onUnauthorized }) {
  const toggleMine = () => onShowMineChange?.(!showMine);
  const [counts, setCounts] = useState(null);
  const [locationError, setLocationError] = useState('');
  const [myCards, setMyCards] = useState(null); // card names; null until loaded
  const [exploring, setExploring] = useState(false); // the other cards stay hidden until asked for

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/tags/my-cards', { headers: authHeaders() })
      .then((res) => {
        if (!cancelled) setMyCards(res.data.cards);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setMyCards([]); // can't tell: fall back to the "add skills" prompt
      });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized]);

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/posts/categories', { params: { distance }, headers: authHeaders() })
      .then((res) => {
        if (cancelled) return;
        setCounts(res.data);
        setLocationError('');
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        if (err.response?.data?.code === 'NO_LOCATION') setLocationError(err.response.data.message);
        setCounts(null);
      });
    return () => {
      cancelled = true;
    };
  }, [distance, onUnauthorized]);

  const mine = FEED_CATEGORIES.filter((c) => myCards?.includes(c.name));
  const others = FEED_CATEGORIES.filter((c) => !myCards?.includes(c.name));
  const tile = (cat) => (
    <CardTile key={cat.name} cat={cat} count={counts?.[cat.name]} distance={distance} onOpen={onOpenCategory} />
  );

  return (
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-ink">Cards</h1>
            <p className="mt-1 text-muted">
              Pick a card to see what people are working on and share your own projects.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={toggleMine}
              aria-pressed={showMine}
              className={showMine ? 'flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover' : buttonClass}
            >
              <FileText {...ICON} size={18} />
              My posts
            </button>
            <button type="button" onClick={onEditInterests} className={buttonClass}>
              <Sparkles {...ICON} size={18} />
              Edit skills &amp; interests
            </button>
          </div>
        </div>

        {showMine && (
          <div className="mt-8">
            <MyPosts onNewPost={toggleMine} onOpenPost={onOpenPost} onUnauthorized={onUnauthorized} />
          </div>
        )}

        {!showMine && (
        <>

        <div className="mt-6">
          <DistanceFilter value={distance} onChange={onDistanceChange} />
          {locationError && <NoLocationNotice message={locationError} />}
        </div>

        {/* Wait for My Cards before showing anything, so cards don't jump between sections */}
        {myCards === null && <p className="mt-8 text-base text-muted">Loading cards…</p>}

        {myCards !== null && (
          <>
            <section className="mt-8">
              <h2 className="text-h3 text-ink">My Cards</h2>
              {mine.length === 0 ? (
                <div className="mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm ring-1 ring-line">
                  <p className="font-medium text-ink">Add some skills or interests to see your cards</p>
                  <button
                    type="button"
                    onClick={onEditInterests}
                    className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover"
                  >
                    Add skills &amp; interests
                  </button>
                </div>
              ) : (
                <div className={gridClass}>{mine.map(tile)}</div>
              )}
            </section>

            {others.length > 0 && (
              <section className="mt-12">
                {exploring ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-h3 text-ink">Explore more cards</h2>
                      <button type="button" onClick={() => setExploring(false)} className={buttonClass}>
                        <ChevronUp {...ICON} size={18} />
                        Hide
                      </button>
                    </div>
                    <div className={gridClass}>{others.map(tile)}</div>
                  </>
                ) : (
                  <button type="button" onClick={() => setExploring(true)} className={`${buttonClass} mx-auto`}>
                    <Compass {...ICON} size={18} />
                    Explore more cards ({others.length})
                  </button>
                )}
              </section>
            )}
          </>
        )}
        </>
        )}
      </div>
    </div>
  );
}
