import { useState } from 'react';
import { CATEGORY_GROUPS } from '../data/taxonomy';
import { Composer } from './Feed';

// Post tab: pick a card, then write the post with the normal Composer (same checks and moderation
// as posting from a card's feed). `draft` pre-fills it ({ category, text, mode, eventDate, ... }),
// e.g. from "Find people to go with" on a campus event or from Make a wish.
export default function NewPost({ draft = null, onPosted, onUnauthorized, children }) {
  const [category, setCategory] = useState(draft?.category || '');

  return (
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl">
        <h1 className="text-ink">Post</h1>
        <p className="mt-1 text-base text-muted">Start something and find people to do it with.</p>

        {children}

        <section aria-label="Write a post" className="mt-8">
          <label htmlFor="new-post-card" className="block text-sm font-medium text-ink">
            Which card is it for?
          </label>
          <select
            id="new-post-card"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="">Choose a card…</option>
            {CATEGORY_GROUPS.map((g) => (
              <optgroup key={g.name} label={g.name}>
                {g.categories.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          {category ? (
            <div className="mt-4">
              <Composer
                key={`${category}-${draft?.text || ''}`}
                category={category}
                draft={draft}
                onPosted={onPosted}
                onUnauthorized={onUnauthorized}
              />
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted">Pick a card first, then write your post.</p>
          )}
        </section>
      </div>
    </div>
  );
}
