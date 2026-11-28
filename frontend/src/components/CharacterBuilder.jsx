import { useEffect, useState } from 'react';
import axios from 'axios';
import { Check, Shuffle, Wand2 } from 'lucide-react';
import options from '../../../shared/figure.json';
import StickFigure from './StickFigure';
import { ICON } from './icons';
import { authHeaders } from '../utils/auth';

const PARTS = [
  { key: 'body', label: 'Body', list: options.body },
  { key: 'hair', label: 'Hair', list: options.hair },
  { key: 'eyes', label: 'Eyes', list: options.eyes },
  { key: 'arms', label: 'Arms & gestures', list: options.arms },
  { key: 'hat', label: 'Hat', list: options.hat },
  { key: 'accessory', label: 'Accessory', list: options.accessory },
];
const pick = (list) => list[Math.floor(Math.random() * list.length)].id;
// Surprise me never changes the accessibility choice (aid): only the person picks that
const surprise = (aid = 'none') => ({
  color: pick(options.colors),
  body: pick(options.body),
  hair: pick(options.hair),
  eyes: pick(options.eyes),
  arms: pick(options.arms),
  hat: pick(options.hat),
  accessory: pick(options.accessory),
  accColor: pick(options.colors),
  aid,
});
const same = (a, b) => a && b && ['color', 'body', 'hair', 'eyes', 'arms', 'hat', 'accessory', 'accColor', 'aid'].every((k) => a[k] === b[k]);

const CHIP = 'rounded-full px-3 py-1.5 text-sm font-medium';
const CHIP_ON = `${CHIP} bg-primary text-on-primary`;
const CHIP_OFF = `${CHIP} bg-surface text-ink ring-1 ring-line hover:bg-soft`;

// Settings > My character: pick each part, "Surprise me", or describe it in words (the AI maps
// the words onto these options only). Live preview; Save stores it on the account.
export default function CharacterBuilder({ onUnauthorized }) {
  const [figure, setFigure] = useState(null);
  const [saved, setSaved] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(''); // '' | 'describe' | 'save'
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/users/me', { headers: authHeaders() })
      .then((res) => {
        if (cancelled) return;
        setFigure(res.data.figure ? { ...surprise(), accessory: 'none', ...res.data.figure } : surprise());
        setSaved(res.data.figure || null);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setError('Could not load your character.');
      });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized]);

  const change = (part, value) => {
    setFigure((f) => ({ ...f, [part]: value }));
    setNote('');
  };

  const describe = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy('describe');
    setError('');
    setNote('');
    try {
      const res = await axios.post('/api/users/me/figure/describe', { text }, { headers: authHeaders() });
      setFigure(res.data.figure);
      setNote(res.data.source === 'ai' ? 'Here’s what we made from that. Press Save to keep it.' : 'We couldn’t read that just now, so here’s a surprise instead.');
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setFigure((f) => surprise(f?.aid)); // AI or network trouble: fall back to Surprise me
      setNote('We couldn’t read that just now, so here’s a surprise instead.');
    } finally {
      setBusy('');
    }
  };

  const save = async () => {
    setBusy('save');
    setError('');
    try {
      const res = await axios.put('/api/users/me/figure', figure, { headers: authHeaders() });
      setSaved(res.data.figure);
      setNote('Saved. Your character now shows on your profile, posts, chats and the map.');
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || 'Could not save your character.');
    } finally {
      setBusy('');
    }
  };

  if (!figure) return error ? <p className="text-sm text-danger">{error}</p> : <p className="text-sm text-muted">Loading your character…</p>;

  return (
    // The preview stays in view while the options scroll: pinned under the top bar on phones,
    // a column beside the options on wider screens. Every change shows in it straight away.
    <div className="xl:grid xl:grid-cols-[14rem_minmax(0,1fr)] xl:items-start xl:gap-6">
      <div className="sticky top-14 z-20 -mx-4 mb-5 flex items-center gap-4 border-b border-line bg-surface/95 px-4 py-3 shadow-sm backdrop-blur sm:top-2 sm:mx-0 sm:rounded-2xl sm:border-0 sm:p-4 sm:ring-1 sm:ring-line xl:top-6 xl:mb-0 xl:flex-col xl:p-5">
        <div className="flex h-24 w-24 shrink-0 items-end justify-center rounded-2xl bg-soft sm:h-32 sm:w-32 xl:h-44 xl:w-44" aria-live="polite">
          <StickFigure figure={figure} size={160} title="Preview of my character" className="h-full w-auto" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2 xl:w-full">
          {!same(figure, saved) && <p className="text-xs font-medium text-primary">Unsaved changes</p>}
          <button
            type="button"
            onClick={() => {
              setFigure((f) => surprise(f?.aid));
              setNote('');
            }}
            className="flex items-center justify-center gap-2 rounded-lg bg-surface px-4 py-2 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft"
          >
            <Shuffle {...ICON} size={18} />
            Surprise me
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy === 'save' || same(figure, saved)}
            className="flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
          >
            <Check {...ICON} size={18} />
            {busy === 'save' ? 'Saving…' : same(figure, saved) ? 'Saved' : 'Save'}
          </button>
        </div>
      </div>

      <div className="min-w-0 space-y-5">
      <form onSubmit={describe} className="rounded-2xl bg-surface p-5 ring-1 ring-line">
        <label htmlFor="describe-figure" className="text-sm font-semibold text-ink">
          Describe it
        </label>
        <p className="text-xs text-muted">e.g. “tall purple person with curly hair, a top hat and lots of arms”. We pick from the options below.</p>
        <div className="mt-2 flex gap-2">
          <input
            id="describe-figure"
            value={text}
            maxLength={200}
            onChange={(e) => setText(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <button
            type="submit"
            disabled={busy === 'describe' || !text.trim()}
            className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-on-primary disabled:opacity-50"
          >
            <Wand2 {...ICON} size={16} />
            {busy === 'describe' ? 'Making…' : 'Make it'}
          </button>
        </div>
      </form>

      {note && (
        <p role="status" className="text-sm text-primary">
          {note}
        </p>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="space-y-4 rounded-2xl bg-surface p-5 ring-1 ring-line">
        <Swatches label="Body colour" value={figure.color} onPick={(id) => change('color', id)} />
        {PARTS.map(({ key, label, list }) => (
          <div key={key}>
            <h3 className="text-sm font-semibold text-ink">{label}</h3>
            <div role="radiogroup" aria-label={label} className="mt-2 flex flex-wrap gap-2">
              {list.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={figure[key] === o.id}
                  onClick={() => change(key, o.id)}
                  className={figure[key] === o.id ? CHIP_ON : CHIP_OFF}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        ))}
        <Swatches label="Hat & accessory colour" value={figure.accColor} onPick={(id) => change('accColor', id)} />
      </div>

      <div className="rounded-2xl bg-surface p-5 ring-1 ring-line">
        <h3 className="text-sm font-semibold text-ink">Accessibility</h3>
        <p className="text-xs text-muted">Show your character the way you get around. Surprise me never changes this.</p>
        <div role="radiogroup" aria-label="Accessibility" className="mt-2 flex flex-wrap gap-2">
          {options.aid.map((o) => (
            <button key={o.id} type="button" role="radio" aria-checked={figure.aid === o.id} onClick={() => change('aid', o.id)} className={figure.aid === o.id ? CHIP_ON : CHIP_OFF}>
              {o.label}
            </button>
          ))}
        </div>
      </div>
      </div>
    </div>
  );
}

function Swatches({ label, value, onPick }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-ink">{label}</h3>
      <div role="radiogroup" aria-label={label} className="mt-2 flex flex-wrap gap-2">
        {options.colors.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={value === c.id}
            aria-label={c.label}
            title={c.label}
            onClick={() => onPick(c.id)}
            className={`h-9 w-9 rounded-full ring-offset-2 ring-offset-surface ${value === c.id ? 'ring-2 ring-ink' : 'ring-1 ring-line'}`}
            style={{ backgroundColor: c.hex }}
          />
        ))}
      </div>
    </div>
  );
}
