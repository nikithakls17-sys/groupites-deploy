import { useEffect, useState } from 'react';
import axios from 'axios';
import { Check } from 'lucide-react';
import { CATEGORY_GROUPS } from '../data/taxonomy';
import { authHeaders } from '../utils/auth';
import { ICON } from '../components/icons';

const matches = (cat, query) => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [cat.name, cat.blurb, ...cat.keywords].some((text) => text.toLowerCase().includes(q));
};

// Small box under the chips: saves an idea for a new category
function SuggestCategory({ onUnauthorized }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState({ state: 'idle', message: '' }); // idle | sending | sent | error

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setStatus({ state: 'sending', message: '' });
    try {
      await axios.post('/api/categories/suggestions', { text }, { headers: authHeaders() });
      setText('');
      setStatus({ state: 'sent', message: 'Thanks! We saved your suggestion.' });
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setStatus({ state: 'error', message: err.response?.data?.message || 'Could not send that. Please try again.' });
    }
  };

  return (
    <form onSubmit={submit} className="mt-8 rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-line">
      <label htmlFor="suggest" className="block text-sm font-medium text-ink">
        Suggest a category
      </label>
      <p className="mt-1 text-xs text-muted">Missing something? Tell us and we&apos;ll look at adding it.</p>
      <div className="mt-3 flex gap-2">
        <input
          id="suggest"
          type="text"
          value={text}
          maxLength={60}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. Chess"
          className="block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        />
        <button
          type="submit"
          disabled={!text.trim() || status.state === 'sending'}
          className="shrink-0 rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-soft disabled:opacity-50"
        >
          {status.state === 'sending' ? 'Sending…' : 'Suggest'}
        </button>
      </div>
      {status.state === 'sent' && <p className="mt-2 text-sm text-ink">{status.message}</p>}
      {status.state === 'error' && <p className="mt-2 text-sm text-danger">{status.message}</p>}
    </form>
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
      setSaveState({ state: 'saved', message: 'Interests saved.' });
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
            <label htmlFor="interest-search" className="sr-only">
              Search categories
            </label>
            <input
              id="interest-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search, e.g. cricket, coding, ceramics"
              className="mt-6 block w-full rounded-lg border border-line bg-surface px-4 py-2.5 text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />

            <div className="mt-6 space-y-6 rounded-2xl bg-surface p-6 shadow-sm ring-1 ring-line">
              {groups.length === 0 && <p className="text-muted">No categories match “{query}”. You can suggest it below.</p>}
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
                {saveState.state === 'saving' ? 'Saving…' : 'Save interests'}
              </button>
            </div>

            <SuggestCategory onUnauthorized={onUnauthorized} />
          </>
        )}
      </div>
    </div>
  );
}
