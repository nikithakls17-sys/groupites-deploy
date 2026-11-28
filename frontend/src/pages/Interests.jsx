import { useEffect, useState } from 'react';
import axios from 'axios';
import { Check, LayoutGrid, Loader2, Plus, Sparkles, Tag, X } from 'lucide-react';
import { getFeedCategory } from '../data/taxonomy';
import { authHeaders } from '../utils/auth';
import SearchBox from '../components/SearchBox';
import { matchesAll, searchWords } from '../utils/search';
import { ICON } from '../components/icons';

// Same normalising as the backend's Tag.normalise, to tell which tags are already mine
const normalise = (text) => text.trim().replace(/\s+/g, ' ').toLowerCase();

// Heading for a card in the shared list; card null holds tags no card fits yet
function CardHeading({ card }) {
  const Icon = (card && getFeedCategory(card)?.icon) || Tag;
  return (
    <h3 className="flex items-center gap-2 text-sm font-medium text-ink">
      <Icon {...ICON} size={18} />
      {card || 'Uncategorized'}
    </h3>
  );
}

// Cards to browse, one at a time: name, and how many of its options are mine
function CardPicker({ groups, active, mine, onPick }) {
  return (
    <div role="tablist" aria-label="Cards" className="flex flex-wrap gap-1.5">
      {groups.map((g) => {
        const key = g.card || 'other';
        const Icon = (g.card && getFeedCategory(g.card)?.icon) || Tag;
        const picked = g.tags.filter((t) => mine.has(normalise(t.label))).length;
        const on = key === active;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onPick(key)}
            className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              on ? 'bg-primary text-on-primary' : 'bg-page text-ink hover:bg-soft'
            }`}
          >
            <Icon {...ICON} size={16} />
            {g.card || 'Uncategorized'}
            {picked > 0 && (
              <span className={`rounded-full px-1.5 text-xs ${on ? 'bg-on-primary/20' : 'bg-soft text-on-soft'}`}>{picked}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// The shared list of skills & interests, grouped by card. Tapping one adds it.
// The search bar above it filters `groups` before they get here.
function TagList({ groups, mine, pending, onPick }) {
  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <section key={group.card || 'other'}>
          <CardHeading card={group.card} />
          <div className="mt-2 flex flex-wrap gap-2">
            {group.tags.map((tag) => {
              const on = mine.has(normalise(tag.label));
              const busy = pending === tag.label;
              return (
                <button
                  key={tag.label}
                  type="button"
                  onClick={() => onPick(tag.label)}
                  disabled={on || Boolean(pending)}
                  aria-pressed={on}
                  title={on ? 'Already in your skills & interests' : undefined}
                  className={
                    on
                      ? 'flex items-center gap-1.5 rounded-full border border-dashed border-line px-3 py-1.5 text-sm text-muted'
                      : 'flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-medium text-ink transition hover:border-primary hover:text-primary disabled:opacity-60'
                  }
                >
                  {on ? (
                    <Check {...ICON} size={16} />
                  ) : busy ? (
                    <Loader2 {...ICON} size={16} className="animate-spin" />
                  ) : (
                    <Plus {...ICON} size={16} />
                  )}
                  {tag.label}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

// The user's skills & interests (tags). Cards page shows the cards these fall under.
// setupMode: still onboarding, so the button finishes setup and needs at least one tag.
// onTagsChange: called after a tag is added or removed, so App can re-check setup.
export default function Interests({ setupMode = false, onTagsChange, onDone, onUnauthorized }) {
  const [myTags, setMyTags] = useState(null); // [{ label, categories }]; null while loading
  const [groups, setGroups] = useState(null); // shared list from GET /api/tags
  const [loadError, setLoadError] = useState('');
  const [pending, setPending] = useState(''); // label being added from the list
  const [listError, setListError] = useState('');
  const [text, setText] = useState('');
  const [status, setStatus] = useState({ state: 'idle', message: '' }); // idle | checking | added | error
  const [query, setQuery] = useState(''); // search over the shared list
  const [activeCard, setActiveCard] = useState(''); // card being browsed ('other' = Uncategorized); '' = the first

  const loadShared = () =>
    axios.get('/api/tags', { headers: authHeaders() }).then((res) => setGroups(res.data));

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      axios.get('/api/tags/mine', { headers: authHeaders() }),
      axios.get('/api/tags', { headers: authHeaders() }),
    ])
      .then(([mine, shared]) => {
        if (cancelled) return;
        setMyTags(mine.data);
        setGroups(shared.data);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setLoadError('Could not load skills & interests. Refresh to try again.');
      });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized]);

  const mine = new Set((myTags || []).map((t) => normalise(t.label)));

  // POST a tag (picked or typed); returns the server's answer
  const addTag = async (value) => {
    const res = await axios.post('/api/tags/mine', { text: value }, { headers: authHeaders() });
    setMyTags((prev) => [...prev, res.data.tag]);
    if (res.data.isNew) loadShared().catch(() => {}); // it's on the shared list for everyone now
    onTagsChange?.();
    return res.data;
  };

  const pick = async (label) => {
    setPending(label);
    setListError('');
    try {
      await addTag(label);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setListError(err.response?.data?.message || `Could not add ${label}. Please try again.`);
    } finally {
      setPending('');
    }
  };

  const submitTyped = async (e) => {
    e.preventDefault();
    const typed = text.trim();
    if (!typed) return;
    setStatus({ state: 'checking', message: '' });
    try {
      const { tag, merged } = await addTag(typed);
      const where = tag.categories.length ? ` under ${tag.categories.join(', ')}` : '';
      setText('');
      setStatus({
        state: 'added',
        message: tag.categories.length
          ? `Added${merged ? ' as' : ''} ${tag.label}${where}.`
          : `Added ${tag.label}. It doesn't fit a card yet, so it's under Uncategorized.`,
      });
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setStatus({ state: 'error', message: err.response?.data?.message || 'Could not add that. Please try again.' });
    }
  };

  const remove = async (tag) => {
    setMyTags((prev) => prev.filter((t) => t !== tag)); // show it gone; put it back if the server says no
    try {
      await axios.delete(`/api/tags/mine/${encodeURIComponent(tag.label)}`, { headers: authHeaders() });
      onTagsChange?.();
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setMyTags((prev) => [...prev, tag]);
      setListError(`Could not remove ${tag.label}. Please try again.`);
    }
  };

  const loaded = myTags !== null && groups !== null;

  // Shared list narrowed by the search: a tag matches on its own name or its card's name
  const words = searchWords(query);
  const shownGroups =
    groups && words.length
      ? groups
          .map((g) => ({ ...g, tags: g.tags.filter((t) => matchesAll(words, `${t.label} ${g.card || 'Uncategorized'}`)) }))
          .filter((g) => g.tags.length > 0)
      : groups;

  const browsing = shownGroups?.find((g) => (g.card || 'other') === activeCard) || shownGroups?.[0];

  return (
    <div className="min-h-screen bg-page px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-ink">Skills &amp; Interests</h1>
            <p className="mt-1 text-muted">Add what you do and love. Your cards are picked from these.</p>
          </div>
          <button
            type="button"
            onClick={() => onDone?.(setupMode)}
            disabled={setupMode && !myTags?.length}
            title={setupMode && !myTags?.length ? 'Add at least one skill or interest first' : undefined}
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <LayoutGrid {...ICON} size={18} />
            {setupMode ? 'Finish setup' : 'See my cards'}
          </button>
        </div>

        {loadError && <p className="mt-6 text-sm text-danger">{loadError}</p>}
        {!loaded && !loadError && <p className="mt-6 text-base text-muted">Loading skills &amp; interests…</p>}

        {loaded && (
          <div className="mt-8 grid grid-cols-1 items-start gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
            {/* Mine: always in view on wide screens */}
            <aside aria-labelledby="mine-heading" className="rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-line lg:sticky lg:top-6">
              <div className="flex items-center justify-between gap-2">
                <h2 id="mine-heading" className="text-h3 text-ink">
                  Yours
                </h2>
                <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-on-primary">{myTags.length}</span>
              </div>
              {myTags.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-line p-4 text-center text-sm text-muted">
                  Nothing yet. Pick from the cards on the right, or add your own below.
                </p>
              ) : (
                <ul className="mt-3 flex flex-wrap gap-2" aria-label="Your skills & interests">
                  {myTags.map((t) => (
                    <li key={t.label}>
                      <span className="flex items-center gap-1 rounded-full bg-primary py-1 pl-3 pr-1 text-sm font-medium text-on-primary">
                        {t.label}
                        <button
                          type="button"
                          onClick={() => remove(t)}
                          aria-label={`Remove ${t.label}`}
                          className="-my-1.5 -mr-2 flex h-8 w-8 items-center justify-center rounded-full hover:bg-on-primary/20"
                        >
                          <X {...ICON} size={14} />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {listError && <p className="mt-3 text-sm text-danger">{listError}</p>}

              {/* Typed tags, checked by AI */}
              <form onSubmit={submitTyped} className="mt-5 border-t border-line pt-4">
                <label htmlFor="add-tag" className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Sparkles {...ICON} size={16} />
                  Add your own
                </label>
                <p className="mt-0.5 text-xs text-muted">We check it and sort it under the right card.</p>
                <div className="mt-2 flex gap-2">
                  <input
                    id="add-tag"
                    type="text"
                    value={text}
                    maxLength={40}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="e.g. Pottery"
                    disabled={status.state === 'checking'}
                    className="block w-full min-w-0 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={!text.trim() || status.state === 'checking'}
                    className="flex shrink-0 items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
                  >
                    {status.state === 'checking' && <Loader2 {...ICON} size={16} className="animate-spin" />}
                    {status.state === 'checking' ? 'Checking…' : 'Add'}
                  </button>
                </div>
                {status.message && (
                  <p className={`mt-2 text-sm ${status.state === 'error' ? 'text-danger' : 'text-ink'}`}>{status.message}</p>
                )}
              </form>
            </aside>

            {/* Options to add: search every card, or browse one card at a time */}
            <section aria-labelledby="browse-heading" className="min-w-0 rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-line">
              <h2 id="browse-heading" className="text-h3 text-ink">
                Browse
              </h2>
              <p className="mt-0.5 text-xs text-muted">Tap one to add it. Ones you already have are ticked.</p>
              <div className="mt-3">
                <SearchBox
                  id="tag-search"
                  label="Search skills & interests"
                  value={query}
                  onChange={setQuery}
                  placeholder="Search every card, e.g. guitar"
                />
              </div>

              {words.length > 0 ? (
                shownGroups.length > 0 ? (
                  <div className="mt-4">
                    <TagList groups={shownGroups} mine={mine} pending={pending} onPick={pick} />
                  </div>
                ) : (
                  <div className="mt-4 text-sm text-muted">
                    <p>Nothing on the list matches &ldquo;{query.trim()}&rdquo;.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setText(query.trim().slice(0, 40));
                        setStatus({ state: 'idle', message: '' });
                        document.getElementById('add-tag')?.focus();
                      }}
                      className="mt-2 flex items-center gap-1.5 font-medium text-link hover:underline"
                    >
                      <Plus {...ICON} size={16} />
                      Add &ldquo;{query.trim()}&rdquo; as a new one
                    </button>
                  </div>
                )
              ) : (
                <>
                  <div className="mt-4">
                    <CardPicker groups={shownGroups} active={browsing?.card || 'other'} mine={mine} onPick={setActiveCard} />
                  </div>
                  {browsing && (
                    <div role="tabpanel" className="mt-3 rounded-xl bg-page p-4">
                      <TagList groups={[browsing]} mine={mine} pending={pending} onPick={pick} />
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
