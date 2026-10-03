import { useEffect, useState } from 'react';
import axios from 'axios';
import { FEED_CATEGORIES } from '../data/taxonomy';
import { authHeaders } from '../utils/auth';
import DistanceFilter, { NoLocationNotice } from '../components/DistanceFilter';

// Big coloured category cards. Clicking one opens that category's feed.
// Each card shows how many posts it has within the chosen distance.
export default function Cards({ distance, onDistanceChange, onOpenCategory, onUnauthorized }) {
  const [counts, setCounts] = useState(null);
  const [locationError, setLocationError] = useState('');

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

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-12 sm:px-6 lg:px-8 dark:bg-gray-950">
      <div className="mx-auto max-w-5xl">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Cards</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Pick a card to see what people are working on and share your own projects.
        </p>

        <div className="mt-6">
          <DistanceFilter value={distance} onChange={onDistanceChange} />
          {locationError && <NoLocationNotice message={locationError} />}
        </div>

        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEED_CATEGORIES.map((cat) => {
            const count = counts?.[cat.name];
            return (
              <button
                key={cat.name}
                type="button"
                onClick={() => onOpenCategory(cat.name)}
                className={`flex min-h-44 flex-col justify-between rounded-2xl bg-linear-to-br ${cat.color} p-6 text-left text-white shadow-md transition hover:-translate-y-0.5 hover:shadow-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-300`}
              >
                <div>
                  <span className="text-4xl" aria-hidden="true">
                    {cat.icon}
                  </span>
                  <h2 className="mt-3 text-xl font-semibold">{cat.name}</h2>
                  <p className="mt-1 text-sm text-white/85">{cat.blurb}</p>
                </div>
                <p className="mt-4 text-sm font-medium text-white/90">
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
