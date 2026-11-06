import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { CircleCheck, Globe, MapPin } from 'lucide-react';
import { authHeaders } from '../utils/auth';
import { timeAgo } from '../utils/time';
import Avatar from '../components/Avatar';
import SearchBox from '../components/SearchBox';
import TagChips from '../components/TagChips';
import { ICON } from '../components/icons';

const DEBOUNCE_MS = 300;
const MIN_CHARS = 2;
const MAX_TAGS = 4;

// Opened from the Find button: one search bar that looks through posts and people.
// The query lives in App.jsx, so coming Back from a result shows the same results.
export default function Find({ query, onQueryChange, onOpenPerson, onOpenPost, onUnauthorized }) {
  const [results, setResults] = useState({ q: '', people: [], posts: [] });
  const [failed, setFailed] = useState(''); // the query whose search failed
  const inputWrap = useRef(null);
  const q = query.trim();
  const tooShort = q.length < MIN_CHARS;
  const error = !tooShort && failed === q ? 'Search failed. Please try again.' : '';
  const loading = !tooShort && results.q !== q && !error;

  useEffect(() => {
    inputWrap.current?.querySelector('input')?.focus();
  }, []);

  // Search a moment after typing stops, not on every key
  useEffect(() => {
    if (tooShort) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      axios
        .get('/api/search', { params: { q }, headers: authHeaders() })
        .then((res) => {
          if (cancelled) return;
          setResults({ q, ...res.data });
          setFailed('');
        })
        .catch((err) => {
          if (cancelled) return;
          if (err.response?.status === 401) return onUnauthorized?.();
          setFailed(q);
        });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, tooShort, onUnauthorized]);

  const current = results.q === q ? results : { people: [], posts: [] };
  const nothing = !tooShort && !loading && !error && current.people.length === 0 && current.posts.length === 0;

  return (
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl">
        <h1 className="text-ink">Find</h1>
        <p className="mt-1 text-muted">Search posts and people by keyword, name, skill or place.</p>

        <div ref={inputWrap} className="mt-6">
          <SearchBox
            id="find-search"
            label="Search posts and people"
            value={query}
            onChange={onQueryChange}
            placeholder="e.g. guitar, photography Kansas City, Maya"
          />
        </div>

        <div className="mt-6" aria-live="polite">
          {tooShort && <p className="text-sm text-muted">Type at least {MIN_CHARS} letters to search.</p>}
          {loading && <p className="text-sm text-muted">Searching…</p>}
          {error && <p className="text-sm text-danger">{error}</p>}
          {nothing && <p className="text-sm text-muted">Nothing matches &ldquo;{q}&rdquo;. Try another word.</p>}
        </div>

        {current.people.length > 0 && (
          <section className="mt-4">
            <h2 className="text-h3 text-ink">People</h2>
            <ul className="mt-3 space-y-2">
              {current.people.map((person) => (
                <li key={person.id}>
                  <button
                    type="button"
                    onClick={() => onOpenPerson(person.id)}
                    className="flex w-full items-start gap-3 rounded-2xl bg-surface p-4 text-left shadow-sm ring-1 ring-line hover:ring-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <Avatar src={person.avatar} name={person.name} className="h-11 w-11 text-lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink">{person.name || 'Unnamed user'}</span>
                      {person.place && (
                        <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                          <MapPin {...ICON} size={14} />
                          {person.place}
                        </span>
                      )}
                      {person.interests.length > 0 && (
                        <span className="mt-2 block">
                          <TagChips tags={person.interests.slice(0, MAX_TAGS)} />
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {current.posts.length > 0 && (
          <section className="mt-8">
            <h2 className="text-h3 text-ink">Posts</h2>
            <ul className="mt-3 space-y-2">
              {current.posts.map((post) => (
                <li key={post.id}>
                  <button
                    type="button"
                    onClick={() => onOpenPost(post)}
                    className="block w-full rounded-2xl bg-surface p-4 text-left shadow-sm ring-1 ring-line hover:ring-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                      <span className="rounded-full bg-soft px-2 py-0.5 font-medium text-on-soft">{post.category}</span>
                      <span className="font-medium text-ink">{post.author.name || 'Unnamed user'}</span>
                      <span>{timeAgo(post.createdAt)}</span>
                      {post.mode === 'online' && (
                        <span className="flex items-center gap-1">
                          <Globe {...ICON} size={14} />
                          Online
                        </span>
                      )}
                      {post.closed && (
                        <span className="flex items-center gap-1">
                          <CircleCheck {...ICON} size={14} />
                          Closed
                        </span>
                      )}
                    </span>
                    {post.snippet ? (
                      <span className="mt-2 block whitespace-pre-wrap text-sm text-ink">{post.snippet}</span>
                    ) : (
                      <span className="mt-2 block text-sm italic text-muted">Picture post</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
