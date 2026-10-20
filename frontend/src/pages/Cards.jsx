import { useEffect, useState } from 'react';
import axios from 'axios';
import { FEED_CATEGORIES } from '../data/taxonomy';
import { authHeaders } from '../utils/auth';
import DistanceFilter, { NoLocationNotice } from '../components/DistanceFilter';
import { ICON } from '../components/icons';

const buttonClass =
  'rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-soft';

// Category cards. Clicking one opens that category's feed.
// Each card shows how many posts it has within the chosen distance.
// By default only the categories picked on the Interests page are shown;
// "Explore more" (exploring=true, kept in App.jsx) shows them all.
export default function Cards({
  distance,
  onDistanceChange,
  exploring,
  onExploringChange,
  onEditInterests,
  onOpenCategory,
  onUnauthorized,
}) {
  const [counts, setCounts] = useState(null);
  const [locationError, setLocationError] = useState('');
  const [myCategories, setMyCategories] = useState(null); // null until loaded

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/users/me', { headers: authHeaders() })
      .then((res) => {
        if (!cancelled) setMyCategories(res.data.categories || []);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setMyCategories([]); // can't tell: fall back to the "pick your interests" prompt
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

  // Wait for the user's interests before showing anything, so cards don't flash
  const visible =
    myCategories === null
      ? []
      : exploring
        ? FEED_CATEGORIES
        : FEED_CATEGORIES.filter((c) => myCategories.includes(c.name));
  const showPrompt = myCategories !== null && !exploring && myCategories.length === 0;

  return (
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <h1 className="text-ink">Cards</h1>
        <p className="mt-1 text-muted">
          Pick a card to see what people are working on and share your own projects.
        </p>

        <div className="mt-6 flex flex-wrap gap-2">
          <button type="button" onClick={onEditInterests} className={buttonClass}>
            Edit interests
          </button>
          <button type="button" onClick={() => onExploringChange(!exploring)} className={buttonClass}>
            {exploring ? 'My interests' : 'Explore more'}
          </button>
        </div>

        <div className="mt-6">
          <DistanceFilter value={distance} onChange={onDistanceChange} />
          {locationError && <NoLocationNotice message={locationError} />}
        </div>

        {showPrompt && (
          <div className="mt-8 rounded-2xl bg-surface p-8 text-center shadow-sm ring-1 ring-line">
            <p className="font-medium text-ink">Pick your interests to see posts you&apos;ll like</p>
            <button
              type="button"
              onClick={onEditInterests}
              className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover"
            >
              Pick interests
            </button>
          </div>
        )}

        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((cat) => {
            const count = counts?.[cat.name];
            const Icon = cat.icon;
            return (
              <button
                key={cat.name}
                type="button"
                onClick={() => onOpenCategory(cat.name)}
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
          })}
        </div>
      </div>
    </div>
  );
}
