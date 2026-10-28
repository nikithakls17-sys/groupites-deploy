import { useEffect, useState } from 'react';
import axios from 'axios';
import { Check, Sparkles, Tag, X } from 'lucide-react';
import { CATEGORY_GROUPS, FEED_CATEGORIES } from '../data/taxonomy';
import { authHeaders } from '../utils/auth';
import { ICON } from '../components/icons';

const matches = (cat, query) => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [cat.name, cat.blurb, ...cat.keywords].some((text) => text.toLowerCase().includes(q));
};

// The user's own interest tags ("ceramics", "bouldering"...), shown under the card each one
// belongs to. The server sorts new tags into cards with AI and ticks those cards straight away.
function YourTags({ onCardsAdded, onUnauthorized }) {
  const [tags, setTags] = useState(null); // [{ label, categories }]; null while loading
  const [text, setText] = useState('');
  const [status, setStatus] = useState({ state: 'idle', message: '' }); // idle | adding | added | error

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/tags/mine', { headers: authHeaders() })
      .then((res) => {
        if (!cancelled) setTags(res.data);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setTags([]);
        setStatus({ state: 'error', message: 'Could not load your interests. Refresh to try again.' });
      });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized]);

  const add = async (e) => {
    e.preventDefault();
    const interest = text.trim();
    if (!interest) return;
    setStatus({ state: 'adding', message: '' });
    try {
      const res = await axios.post('/api/tags/mine', { text: interest }, { headers: authHeaders() });
      const { tag, categories } = res.data;
      setTags((prev) => [...prev, tag]);
      onCardsAdded(tag.categories, categories);
      setText('');
      setStatus({
        state: 'added',
        message: tag.categories.length
          ? `Added “${tag.label}” to ${tag.categories.join(', ')}.`
          : `Added “${tag.label}”. No card fits it yet, so it's under “No card yet”.`,
      });
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setStatus({ state: 'error', message: err.response?.data?.message || 'Could not add that. Please try again.' });
    }
  };

  const remove = async (tag) => {
    setTags((prev) => prev.filter((t) => t !== tag)); // show it gone; put it back if the server says no
    try {
      await axios.delete(`/api/tags/mine/${encodeURIComponent(tag.label)}`, { headers: authHeaders() });
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setTags((prev) => [...prev, tag]);
      setStatus({ state: 'error', message: `Could not remove “${tag.label}”. Please try again.` });
    }
  };

  // Cards (in list order) with their tags under them, then tags no card fits yet
  const sections = tags
    ? [
        ...FEED_CATEGORIES.map((cat) => ({ cat, tags: tags.filter((t) => t.categories.includes(cat.name)) })),
        { cat: { name: 'No card yet', icon: Tag }, tags: tags.filter((t) => t.categories.length === 0) },
      ].filter((s) => s.tags.length > 0)
    : [];

  return (
    <section className="mt-6 rounded-2xl bg-surface p-6 shadow-sm ring-1 ring-line">
      <h2 className="flex items-center gap-2 text-h3 text-ink">
        <Sparkles {...ICON} size={20} />
        Your interests
      </h2>
      <p className="mt-1 text-xs text-muted">
        Add anything you&apos;re into, in your own words. Each one goes on your profile and is sorted under the
        right card automatically.
      </p>

      <form onSubmit={add} className="mt-4 flex gap-2">
        <label htmlFor="add-interest" className="sr-only">
          Add an interest
        </label>
        <input
          id="add-interest"
          type="text"
          value={text}
          maxLength={40}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. Ceramics"
          className="block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        />
        <button
          type="submit"
          disabled={!text.trim() || status.state === 'adding' || tags === null}
          className="shrink-0 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
        >
          {status.state === 'adding' ? 'Adding…' : 'Add'}
        </button>
      </form>
      {status.message && (
        <p className={`mt-2 text-sm ${status.state === 'error' ? 'text-danger' : 'text-ink'}`}>{status.message}</p>
      )}

      {tags === null && <p className="mt-4 text-base text-muted">Loading your interests…</p>}
      {tags?.length === 0 && status.state !== 'error' && (
        <p className="mt-4 text-sm text-muted">No interests yet. Add your first one above.</p>
      )}

      <div className="mt-4 space-y-4">
        {sections.map(({ cat, tags: cardTags }) => {
          const Icon = cat.icon;
          return (
            <div key={cat.name}>
              <p className="flex items-center gap-2 text-sm font-medium text-ink">
                <Icon {...ICON} size={18} />
                {cat.name}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {cardTags.map((t) => (
                  <span
                    key={t.label}
                    className="flex items-center gap-1 rounded-full bg-soft py-1 pl-3 pr-1 text-sm text-on-soft"
                  >
                    {t.label}
                    <button
                      type="button"
                      onClick={() => remove(t)}
                      aria-label={`Remove ${t.label}`}
                      className="rounded-full p-0.5 hover:bg-surface"
                    >
                      <X {...ICON} size={14} />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// Pick the post categories you care about. The Cards page shows only these by default.
export default function Interests({ onDone, onUnauthorized }) {
  const [saved, setSaved] = useState(null); // categories as stored on the server; null while loading
  const [selected, setSelected] = useState([]);
  const [query, setQuery] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saveState, setSaveState] = useState({ state: 'idle', message: '' }); // idle | saving | saved | error

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/users/me', { headers: authHeaders() })
      .then((res) => {
        if (cancelled) return;
        setSaved(res.data.categories || []);
        setSelected(res.data.categories || []);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setLoadError('Could not load your interests. Refresh to try again.');
      });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized]);

  const toggle = (name) => {
    setSelected((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]));
    setSaveState({ state: 'idle', message: '' });
  };

  const save = async () => {
    setSaveState({ state: 'saving', message: '' });
    try {
      const res = await axios.put('/api/users/me/categories', { categories: selected }, { headers: authHeaders() });
      setSaved(res.data.categories);
      setSelected(res.data.categories);
      setSaveState({ state: 'saved', message: 'Cards saved.' });
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setSaveState({ state: 'error', message: err.response?.data?.message || 'Could not save. Please try again.' });
    }
  };

  const unchanged = saved !== null && saved.length === selected.length && saved.every((c) => selected.includes(c));
  const groups = CATEGORY_GROUPS.map((g) => ({ ...g, categories: g.categories.filter((c) => matches(c, query)) })).filter(
    (g) => g.categories.length > 0
  );

  return (
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl">
        <h1 className="text-ink">Interests</h1>
        <p className="mt-1 text-muted">Pick what you&apos;re into. Your Cards page shows posts from these first.</p>

        {loadError && <p className="mt-6 text-sm text-danger">{loadError}</p>}
        {saved === null && !loadError && <p className="mt-6 text-base text-muted">Loading interests…</p>}

        {saved !== null && (
          <>
            <YourTags
              onUnauthorized={onUnauthorized}
              onCardsAdded={(matched, categories) => {
                // Already saved on the server; tick them here too, keeping any unsaved picks
                setSaved(categories);
                setSelected((prev) => [...prev, ...matched.filter((c) => !prev.includes(c))]);
              }}
            />

            <h2 className="mt-10 text-h3 text-ink">Cards you follow</h2>
            <p className="mt-1 text-xs text-muted">Your interests tick these for you. You can also pick cards yourself.</p>
            <label htmlFor="interest-search" className="sr-only">
              Search categories
            </label>
            <input
              id="interest-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search, e.g. cricket, coding, ceramics"
              className="mt-3 block w-full rounded-lg border border-line bg-surface px-4 py-2.5 text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />

            <div className="mt-6 space-y-6 rounded-2xl bg-surface p-6 shadow-sm ring-1 ring-line">
              {groups.length === 0 && <p className="text-muted">No categories match “{query}”. Add it as your own interest above.</p>}
              {groups.map((group) => (
                <section key={group.name}>
                  <h2 className="text-h3 text-ink">{group.name}</h2>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {group.categories.map((cat) => {
                      const on = selected.includes(cat.name);
                      const Icon = cat.icon;
                      return (
                        <button
                          key={cat.name}
                          type="button"
                          onClick={() => toggle(cat.name)}
                          aria-pressed={on}
                          title={cat.blurb}
                          className={
                            on
                              ? 'flex items-center gap-2 rounded-full border border-primary bg-soft px-3 py-1.5 text-sm font-medium text-on-soft'
                              : 'flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-sm font-medium text-ink hover:bg-soft'
                          }
                        >
                          <Icon {...ICON} size={18} />
                          {cat.name}
                          {on && <Check {...ICON} size={18} />}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
              {saveState.state === 'saved' && <p className="text-sm text-ink">{saveState.message}</p>}
              {saveState.state === 'error' && <p className="text-sm text-danger">{saveState.message}</p>}
              <span className="text-xs text-muted">{selected.length} selected</span>
              {saveState.state === 'saved' && (
                <button
                  type="button"
                  onClick={onDone}
                  className="rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-soft"
                >
                  See my cards
                </button>
              )}
              <button
                type="button"
                onClick={save}
                disabled={unchanged || saveState.state === 'saving'}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saveState.state === 'saving' ? 'Saving…' : 'Save cards'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
