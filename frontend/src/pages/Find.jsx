import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { BadgeCheck, CalendarDays, CircleCheck, Dices, Globe, GraduationCap, MapPin, PartyPopper, RotateCcw, SlidersHorizontal, Users } from 'lucide-react';
import { authHeaders } from '../utils/auth';
import { endOfDay, formatEventDate, startOfDay, timeAgo } from '../utils/time';
import { FEED_CATEGORIES } from '../data/taxonomy';
import Avatar from '../components/Avatar';
import DistanceFilter from '../components/DistanceFilter';
import SearchBox from '../components/SearchBox';
import TagChips from '../components/TagChips';
import VerifiedBadge from '../components/VerifiedBadge';
import { ICON } from '../components/icons';
import { EMPTY_SEARCH } from '../utils/findSearch';

const DEBOUNCE_MS = 300;
// Distance choices on Find: 5 / 10 / 25 / 50 miles (the feeds keep their own list)
const SEARCH_DISTANCE_OPTIONS = [
  { value: 'any', label: 'Anywhere' },
  { value: '5', label: '5 miles' },
  { value: '10', label: '10 miles' },
  { value: '25', label: '25 miles' },
  { value: '50', label: '50 miles' },
];
const MAX_TAGS = 4;

const TYPES = [
  { value: 'all', label: 'Everything' },
  { value: 'people', label: 'People' },
  { value: 'posts', label: 'Posts' },
];

const INPUT =
  'mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary';
const LABEL = 'block text-sm font-medium text-ink';

// Query string for /api/search; empty filters are left out
function toParams(s) {
  const p = { type: s.type };
  if (s.q.trim()) p.q = s.q.trim();
  if (s.tag.trim()) {
    p.tag = s.tag.trim();
    p.tagKind = s.tagKind;
  }
  if (s.certified) p.certified = '1';
  if (s.card) p.card = s.card;
  if (s.mode) p.mode = s.mode;
  if (s.open) p.open = '1';
  if (s.university) p.university = '1';
  if (s.distance !== 'any') p.distance = s.distance;
  // Dates are local days; send the start / end of each day so the server compares exact times
  if (s.from) p.from = startOfDay(s.from);
  if (s.to) p.to = endOfDay(s.to);
  if (String(s.people).trim()) p.people = String(s.people).trim();
  return p;
}

// Has the user picked any filter (other than the search words)?
const hasCriteria = (s) =>
  Boolean(
    s.q.trim().length >= 2 || s.tag.trim() || s.certified || s.card || s.mode || s.university || s.distance !== 'any' || s.from || s.to || String(s.people).trim()
  );

// "People needed: 3-5", "People needed: 4+" ...
function peopleText(min, max) {
  if (min && max) return min === max ? `${min} ${min === 1 ? 'person' : 'people'} needed` : `${min}-${max} people needed`;
  if (min) return `${min}+ people needed`;
  if (max) return `Up to ${max} people`;
  return '';
}

function Check({ id, checked, onChange, children }) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-sm text-ink">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-primary" />
      {children}
    </label>
  );
}

function PersonResult({ person, onOpen }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(person.id)}
      className="flex w-full items-start gap-3 rounded-2xl bg-surface p-4 text-left shadow-sm ring-1 ring-line hover:ring-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <Avatar src={person.avatar} name={person.name} figure={person.figure} className="h-11 w-11 text-lg" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 font-medium text-ink">
          {person.name || 'Unnamed user'}
          <VerifiedBadge verified={person.verified} showUnverified />
        </span>
        <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted">
          {person.place && (
            <span className="flex items-center gap-1">
              <MapPin {...ICON} size={14} />
              {person.place}
            </span>
          )}
          {person.university && (
            <span className="flex items-center gap-1">
              <GraduationCap {...ICON} size={14} />
              {person.university}
            </span>
          )}
        </span>
        {person.certifiedSkills.length > 0 && (
          <span className="mt-2 flex flex-wrap gap-1.5">
            {person.certifiedSkills.map((s) => (
              <span
                key={s}
                className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-on-accent"
              >
                <BadgeCheck {...ICON} size={14} />
                {s}
              </span>
            ))}
          </span>
        )}
        {person.interests.length > 0 && (
          <span className="mt-2 block">
            <TagChips tags={person.interests.slice(0, MAX_TAGS)} />
          </span>
        )}
      </span>
    </button>
  );
}

function PostResult({ post, onOpen }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(post)}
      className="block w-full rounded-2xl bg-surface p-4 text-left shadow-sm ring-1 ring-line hover:ring-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <span className="rounded-full bg-soft px-2 py-0.5 font-medium text-on-soft">{post.category}</span>
        <span className="inline-flex items-center gap-1 font-medium text-ink">
          {post.author.name || 'Unnamed user'}
          <VerifiedBadge verified={post.author.verified} compact />
        </span>
        <span>{timeAgo(post.createdAt)}</span>
        {post.where && (
          <span className="flex items-center gap-1">
            {post.mode === 'online' ? <Globe {...ICON} size={14} /> : <MapPin {...ICON} size={14} />}
            {post.where}
          </span>
        )}
        {post.closed && (
          <span className="flex items-center gap-1">
            <CircleCheck {...ICON} size={14} />
            Closed
          </span>
        )}
      </span>
      {(post.eventDate || peopleText(post.peopleNeededMin, post.peopleNeededMax)) && (
        <span className="mt-1 flex flex-wrap gap-x-3 text-xs font-medium text-ink">
          {post.eventDate && (
            <span className="flex items-center gap-1">
              <CalendarDays {...ICON} size={14} />
              {formatEventDate(post.eventDate)}
            </span>
          )}
          {peopleText(post.peopleNeededMin, post.peopleNeededMax) && (
            <span className="flex items-center gap-1">
              <Users {...ICON} size={14} />
              {peopleText(post.peopleNeededMin, post.peopleNeededMax)}
            </span>
          )}
        </span>
      )}
      {post.why && <span className="mt-1 block text-xs text-primary">{post.why}</span>}
      {post.snippet ? (
        <span className="mt-2 block whitespace-pre-wrap text-sm text-ink">{post.snippet}</span>
      ) : (
        <span className="mt-2 block text-sm italic text-muted">Picture post</span>
      )}
    </button>
  );
}

// Lists of people and posts from either search
function Results({ people, posts, onOpenPerson, onOpenPost }) {
  return (
    <>
      {people.length > 0 && (
        <section className="mt-6">
          <h2 className="text-h3 text-ink">People</h2>
          <ul className="mt-3 space-y-2">
            {people.map((p) => (
              <li key={p.id}>
                <PersonResult person={p} onOpen={onOpenPerson} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {posts.length > 0 && (
        <section className="mt-8">
          <h2 className="text-h3 text-ink">Posts</h2>
          <ul className="mt-3 space-y-2">
            {posts.map((p) => (
              <li key={p.id}>
                <PostResult post={p} onOpen={onOpenPost} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

// "Find fun things to do around me right now": recent open posts in the fun cards near me
function FunNow({ onBack, onOpenPost, onEditProfile, onUnauthorized }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null); // { message, needsProfile }

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/search/fun-now', { headers: authHeaders() })
      .then((res) => !cancelled && setData(res.data))
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setError({
          message: err.response?.data?.message || 'Could not load things to do. Please try again.',
          needsProfile: err.response?.data?.code === 'NO_PLACE',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized]);

  return (
    <>
      <button type="button" onClick={onBack} className="text-sm font-medium text-link hover:text-link-hover">
        ← Back to search
      </button>
      <h1 className="mt-3 flex items-center gap-3 text-ink">
        <PartyPopper {...ICON} size={28} />
        Fun things to do right now
      </h1>
      {data && (
        <p className="mt-1 text-muted">
          Open in-person posts from the last {data.days} days
          {data.university ? ` at ${data.university} or` : ''} within {data.miles} miles of you, for sports, music,
          games, food, the outdoors and more.
        </p>
      )}
      <div className="mt-6" aria-live="polite">
        {!data && !error && <p className="text-sm text-muted">Looking around you…</p>}
        {error && (
          <div className="rounded-2xl bg-surface p-6 text-sm text-ink ring-1 ring-line">
            <p>{error.message}</p>
            {error.needsProfile && (
              <button
                type="button"
                onClick={onEditProfile}
                className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover"
              >
                Go to Profile
              </button>
            )}
          </div>
        )}
        {data?.posts.length === 0 && (
          <p className="text-sm text-muted">Nothing fun posted around you in the last few days. Why not post something?</p>
        )}
      </div>
      {data && <Results people={[]} posts={data.posts} onOpenPost={onOpenPost} />}
    </>
  );
}

const UNIVERSITY_PREVIEW = 3;

// "At Your University": open posts and events by verified students at my university, soonest
// first. Only verified students see it (the server answers 403 for anyone else, and then it hides).
export function UniversityFeed({ onOpenPost, onUnauthorized }) {
  const [data, setData] = useState(null); // { university, posts }
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState('');
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/search/university', { headers: authHeaders() })
      .then((res) => !cancelled && setData(res.data))
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        if (err.response?.status === 403) return setHidden(true);
        setError('Could not load posts from your university.');
      });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized]);

  if (hidden || (!data && !error)) return null;
  const posts = data?.posts || [];
  const shown = showAll ? posts : posts.slice(0, UNIVERSITY_PREVIEW);

  return (
    <section aria-labelledby="uni-feed-heading" className="mt-6 rounded-2xl bg-soft p-5">
      <h2 id="uni-feed-heading" className="flex items-center gap-2 text-h3 text-on-soft">
        <GraduationCap {...ICON} />
        At {data?.university || 'your university'}
      </h2>
      <p className="mt-1 text-sm text-on-soft">Open posts and events from verified students at your university, soonest first.</p>
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      {data && posts.length === 0 && (
        <p className="mt-3 text-sm text-on-soft">Nothing posted by your classmates yet. Be the first to start something!</p>
      )}
      <ul className="mt-3 space-y-3">
        {shown.map((p) => (
          <li key={p.id}>
            <PostResult post={p} onOpen={onOpenPost} />
          </li>
        ))}
      </ul>
      {posts.length > UNIVERSITY_PREVIEW && (
        <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-3 text-sm font-medium text-link hover:underline">
          {showAll ? 'Show fewer' : `Show all ${posts.length}`}
        </button>
      )}
    </section>
  );
}

// "Surprise Me": a random handful of open posts near me that match my skills & interests.
// "Surprise me again" asks for a new random pick.
function Surprise({ onBack, onOpenPost, onEditInterests, onUnauthorized }) {
  const [data, setData] = useState(null); // { posts, message?, code? }
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/search/surprise', { headers: authHeaders() })
      .then((res) => {
        if (cancelled) return;
        setData(res.data);
        setError('');
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setError(err.response?.data?.message || 'Could not pick a surprise. Please try again.');
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [round, onUnauthorized]);

  const again = () => {
    setLoading(true);
    setRound((r) => r + 1);
  };

  return (
    <>
      <button type="button" onClick={onBack} className="text-sm font-medium text-link hover:text-link-hover">
        ← Back to search
      </button>
      <h1 className="mt-3 flex items-center gap-3 text-ink">
        <Dices {...ICON} size={28} />
        Surprise me
      </h1>
      <p className="mt-1 text-muted">
        A random mix of open posts near you that match your skills &amp; interests. Find something fun to join!
      </p>
      <div className="mt-6" aria-live="polite">
        {loading && <p className="text-sm text-muted">Picking something for you…</p>}
        {!loading && error && <p className="text-sm text-danger">{error}</p>}
        {!loading && data?.posts.length === 0 && (
          <div className="rounded-2xl bg-surface p-6 text-sm text-ink ring-1 ring-line">
            <p>{data.message}</p>
            {data.code === 'NO_TAGS' && (
              <button
                type="button"
                onClick={onEditInterests}
                className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover"
              >
                Add skills &amp; interests
              </button>
            )}
          </div>
        )}
      </div>
      {!loading && data && <Results people={[]} posts={data.posts} onOpenPost={onOpenPost} />}
      {!loading && data?.posts.length > 0 && (
        <button
          type="button"
          onClick={again}
          className="mt-6 flex items-center gap-2 rounded-lg px-4 py-2 font-medium text-link ring-1 ring-line hover:bg-soft"
        >
          <Dices {...ICON} size={18} />
          Surprise me again
        </button>
      )}
    </>
  );
}

// Opened from the Find button: keyword search plus filters for people and posts,
// and a one-tap "fun things near me right now".
export default function Find({ search, onSearchChange, onOpenPerson, onOpenPost, onEditProfile, onEditInterests, onUnauthorized }) {
  const s = { ...EMPTY_SEARCH, ...search };
  const set = (changes) => onSearchChange({ ...s, ...changes });
  const [showFilters, setShowFilters] = useState(() => hasCriteria({ ...s, q: '' }));
  const [results, setResults] = useState({ key: '', people: [], posts: [] });
  const [failed, setFailed] = useState({ key: '', message: '' });
  const inputWrap = useRef(null);

  // Search right away with nothing typed (shows everything) or 2+ letters; one letter is too vague
  const ready = s.q.trim().length !== 1;
  const key = JSON.stringify(toParams(s));
  const error = failed.key === key ? failed.message : '';
  const loading = ready && results.key !== key && !error;

  useEffect(() => {
    if (s.view === 'search') inputWrap.current?.querySelector('input')?.focus();
  }, [s.view]);

  // Search a moment after typing stops, not on every key
  useEffect(() => {
    if (!ready || s.view !== 'search') return;
    let cancelled = false;
    const timer = setTimeout(() => {
      axios
        .get('/api/search', { params: JSON.parse(key), headers: authHeaders() })
        .then((res) => {
          if (cancelled) return;
          setResults({ key, ...res.data });
          setFailed({ key: '', message: '' });
        })
        .catch((err) => {
          if (cancelled) return;
          if (err.response?.status === 401) return onUnauthorized?.();
          setFailed({ key, message: err.response?.data?.message || 'Search failed. Please try again.' });
        });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, ready, s.view, onUnauthorized]);

  const current = results.key === key ? results : { people: [], posts: [] };
  const nothing = ready && !loading && !error && current.people.length === 0 && current.posts.length === 0;
  const peopleOnly = s.type === 'people';
  const postsOnly = s.type === 'posts';

  return (
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        {s.view === 'fun' ? (
          <FunNow
            onBack={() => set({ view: 'search' })}
            onOpenPost={onOpenPost}
            onEditProfile={onEditProfile}
            onUnauthorized={onUnauthorized}
          />
        ) : s.view === 'surprise' ? (
          <Surprise
            onBack={() => set({ view: 'search' })}
            onOpenPost={onOpenPost}
            onEditInterests={onEditInterests}
            onUnauthorized={onUnauthorized}
          />
        ) : (
          <>
            <h1 className="text-ink">Find</h1>
            <p className="mt-1 text-muted">Search people by name, or posts by activity. Add filters to narrow it down.</p>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => set({ view: 'fun' })}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-accent px-5 py-4 text-base font-semibold text-on-accent shadow-sm hover:bg-accent-hover"
              >
                <PartyPopper {...ICON} />
                Fun things to do right now
              </button>
              <button
                type="button"
                onClick={() => set({ view: 'surprise' })}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-4 text-base font-semibold text-on-primary shadow-sm hover:bg-primary-hover"
              >
                <Dices {...ICON} />
                Surprise me
              </button>
            </div>

            <UniversityFeed onOpenPost={onOpenPost} onUnauthorized={onUnauthorized} />

            <div ref={inputWrap} className="mt-6">
              <SearchBox
                id="find-search"
                label="Search posts and people"
                value={s.q}
                onChange={(q) => set({ q })}
                placeholder="Keywords, e.g. guitar jam, Maya, Kansas City"
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1" role="group" aria-label="Looking for">
                {TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => set({ type: t.value })}
                    aria-pressed={s.type === t.value}
                    className={
                      s.type === t.value
                        ? 'rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-on-primary'
                        : 'rounded-full bg-surface px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft'
                    }
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                aria-expanded={showFilters}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-ink hover:bg-soft"
              >
                <SlidersHorizontal {...ICON} size={18} />
                {showFilters ? 'Hide filters' : 'Advanced filters'}
              </button>
            </div>

            {showFilters && (
              <div className="mt-4 space-y-5 rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-line">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="find-tag" className={LABEL}>
                      Skill or interest
                    </label>
                    <input
                      id="find-tag"
                      type="text"
                      value={s.tag}
                      maxLength={60}
                      onChange={(e) => set({ tag: e.target.value })}
                      placeholder="e.g. photography"
                      className={INPUT}
                    />
                  </div>
                  <div>
                    <label htmlFor="find-tag-kind" className={LABEL}>
                      Count it as
                    </label>
                    <select
                      id="find-tag-kind"
                      value={s.tagKind}
                      onChange={(e) => set({ tagKind: e.target.value })}
                      disabled={!s.tag.trim()}
                      className={`${INPUT} disabled:opacity-50`}
                    >
                      <option value="any">Skill or interest</option>
                      <option value="skill">Skill (has a certification for it)</option>
                      <option value="interest">Interest (no certification)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="find-card" className={LABEL}>
                      Card
                    </label>
                    <select id="find-card" value={s.card} onChange={(e) => set({ card: e.target.value })} className={INPUT}>
                      <option value="">All cards</option>
                      {FEED_CATEGORIES.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="find-mode" className={LABEL}>
                      Post activity
                    </label>
                    <select
                      id="find-mode"
                      value={s.mode}
                      onChange={(e) => set({ mode: e.target.value })}
                      disabled={peopleOnly}
                      className={`${INPUT} disabled:opacity-50`}
                    >
                      <option value="">In person or online</option>
                      <option value="in-person">In person</option>
                      <option value="online">Online</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  <Check id="find-certified" checked={s.certified} onChange={(certified) => set({ certified })}>
                    Has certifications{s.tag.trim() ? ` for “${s.tag.trim()}”` : ''}
                  </Check>
                  <Check id="find-university" checked={s.university} onChange={(university) => set({ university })}>
                    At my university
                  </Check>
                  {!peopleOnly && (
                    <Check id="find-open" checked={s.open} onChange={(open) => set({ open })}>
                      Open posts only
                    </Check>
                  )}
                </div>

                <fieldset disabled={peopleOnly} className="grid grid-cols-1 gap-4 disabled:opacity-50 sm:grid-cols-3">
                  <legend className="sr-only">Post filters</legend>
                  <div>
                    <label htmlFor="find-from" className={LABEL}>
                      Happening from
                    </label>
                    <input id="find-from" type="date" value={s.from} max={s.to || undefined} onChange={(e) => set({ from: e.target.value })} className={INPUT} />
                  </div>
                  <div>
                    <label htmlFor="find-to" className={LABEL}>
                      Until
                    </label>
                    <input id="find-to" type="date" value={s.to} min={s.from || undefined} onChange={(e) => set({ to: e.target.value })} className={INPUT} />
                  </div>
                  <div>
                    <label htmlFor="find-people" className={LABEL}>
                      People needed
                    </label>
                    <input
                      id="find-people"
                      type="number"
                      min="1"
                      max="1000"
                      value={s.people}
                      onChange={(e) => set({ people: e.target.value })}
                      placeholder="e.g. 4"
                      className={INPUT}
                    />
                  </div>
                </fieldset>

                <DistanceFilter value={s.distance} onChange={(distance) => set({ distance })} options={SEARCH_DISTANCE_OPTIONS} />

                <button
                  type="button"
                  onClick={() => onSearchChange({ ...EMPTY_SEARCH, q: s.q, type: s.type })}
                  className="flex items-center gap-1.5 text-sm font-medium text-link hover:text-link-hover"
                >
                  <RotateCcw {...ICON} size={16} />
                  Clear filters
                </button>
              </div>
            )}

            <div className="mt-6" aria-live="polite">
              {!ready && <p className="text-sm text-muted">Type at least 2 letters to search.</p>}
              {ready && !loading && !error && !hasCriteria(s) && !nothing && (
                <p className="text-sm text-muted">Showing everyone and the newest posts. Type or add filters to narrow it down.</p>
              )}
              {loading && <p className="text-sm text-muted">Searching…</p>}
              {error && <p className="text-sm text-danger">{error}</p>}
              {nothing && <p className="text-sm text-muted">Nothing matches. Try fewer filters or another word.</p>}
            </div>

            <Results
              people={postsOnly ? [] : current.people}
              posts={peopleOnly ? [] : current.posts}
              onOpenPerson={onOpenPerson}
              onOpenPost={onOpenPost}
            />
          </>
        )}
      </div>
    </div>
  );
}
