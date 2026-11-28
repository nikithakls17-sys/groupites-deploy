import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Check, ImagePlus, MessageSquareHeart, X } from 'lucide-react';
import { ICON } from './icons';
import { authHeaders } from '../utils/auth';
import { PICTURE_TYPES, pictureProblem, resizeImage } from '../utils/images';
import SURVEY from '../../../shared/survey.json';

// Feedback on every page (logged in or not): a short survey (shared/survey.json) with four 1-10
// sliders, multiple-choice questions, "Anything else?" and an optional screenshot. Sent with the
// page and device info.
//   Desktop: a tab on the right edge. Phones: a small round button in the top bar's corner (never
//   over the bottom menu or the map buttons). Me > Send feedback opens it too (openFeedback()).
const OPEN_EVENT = 'groupites:feedback';
export const openFeedback = () => window.dispatchEvent(new Event(OPEN_EVENT));

function deviceInfo() {
  const touch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  return {
    userAgent: navigator.userAgent,
    screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    language: navigator.language || '',
    mode: document.documentElement.dataset.mode || '',
    touch,
  };
}

const START = () => Object.fromEntries(SURVEY.sliders.map((s) => [s.id, 5]));
const NONE = () => Object.fromEntries(SURVEY.choices.map((q) => [q.id, []]));

export default function FeedbackButton() {
  const [open, setOpen] = useState(false);
  const [scores, setScores] = useState(START);
  const [choices, setChoices] = useState(NONE);
  const [message, setMessage] = useState('');
  const [screenshot, setScreenshot] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const fileInput = useRef(null);
  const closeButton = useRef(null);

  const start = () => {
    setScores(START());
    setChoices(NONE());
    setMessage('');
    setScreenshot('');
    setError('');
    setSent(false);
    setOpen(true);
  };

  useEffect(() => {
    window.addEventListener(OPEN_EVENT, start);
    return () => window.removeEventListener(OPEN_EVENT, start);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    closeButton.current?.focus();
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const toggle = (q, id) =>
    setChoices((c) => {
      const on = c[q].includes(id);
      // "Nothing" / "No problems" don't mix with the other answers
      const lone = ['nothing', 'none'];
      let next = on ? c[q].filter((x) => x !== id) : [...c[q], id];
      if (!on && lone.includes(id)) next = [id];
      else if (!on) next = next.filter((x) => !lone.includes(x));
      return { ...c, [q]: next };
    });

  const pick = async (file) => {
    if (!file) return;
    const problem = pictureProblem(file);
    if (problem) return setError(problem);
    try {
      setScreenshot(await resizeImage(file, 1280, 0.75));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setSending(true);
    setError('');
    try {
      await axios.post(
        '/api/feedback',
        { scores, choices, message, screenshot: screenshot || undefined, page: window.location.pathname + window.location.hash, device: deviceInfo() },
        { headers: authHeaders() }
      );
      setSent(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send it. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {/* Desktop and tablet: a tab on the right edge */}
      <button
        type="button"
        onClick={start}
        aria-haspopup="dialog"
        className="fixed right-0 top-1/2 z-40 hidden -translate-y-1/2 items-center gap-1.5 rounded-l-lg bg-primary px-2 py-3 text-xs font-semibold text-on-primary shadow-lg [writing-mode:vertical-rl] hover:bg-primary-hover sm:flex"
      >
        <MessageSquareHeart {...ICON} size={16} className="rotate-90" />
        Feedback
      </button>
      {/* Phones: a small round button in the top bar's corner */}
      <button
        type="button"
        onClick={start}
        aria-haspopup="dialog"
        aria-label="Feedback"
        className="fixed right-3 top-2 z-40 flex h-10 w-10 items-center justify-center rounded-full bg-surface text-primary shadow-md ring-1 ring-line sm:hidden"
      >
        <MessageSquareHeart {...ICON} size={20} />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-scrim p-0 sm:items-center sm:p-4" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="feedback-title"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="feedback-title" className="text-h3 text-ink">
                Quick survey
              </h2>
              <button ref={closeButton} type="button" onClick={() => setOpen(false)} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-soft">
                <X {...ICON} size={18} />
              </button>
            </div>

            {sent ? (
              <div className="py-6 text-center">
                <p className="text-lg font-semibold text-ink">Thank you!</p>
                <p className="mt-1 text-sm text-muted">We read every answer. It really helps.</p>
                <button type="button" onClick={() => setOpen(false)} className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover">
                  Close
                </button>
              </div>
            ) : (
              <form onSubmit={submit} className="mt-2 space-y-5">
                <p className="text-sm text-muted">About a minute. Everything except the sliders is optional.</p>

                {SURVEY.sliders.map((s) => (
                  <div key={s.id}>
                    <label htmlFor={`fb-${s.id}`} className="flex items-baseline justify-between gap-3 text-sm font-medium text-ink">
                      {s.label}
                      <span className="shrink-0 rounded-full bg-soft px-2 py-0.5 text-sm font-bold text-on-soft">{scores[s.id]}</span>
                    </label>
                    <input
                      id={`fb-${s.id}`}
                      type="range"
                      min="1"
                      max="10"
                      step="1"
                      value={scores[s.id]}
                      onChange={(e) => setScores((v) => ({ ...v, [s.id]: Number(e.target.value) }))}
                      aria-valuetext={`${scores[s.id]} out of 10`}
                      className="mt-2 h-8 w-full cursor-pointer accent-[var(--primary)]"
                    />
                    <div className="flex justify-between text-xs text-muted">
                      <span>1 · {s.low}</span>
                      <span>{s.high} · 10</span>
                    </div>
                  </div>
                ))}

                {SURVEY.choices.map((q) => (
                  <fieldset key={q.id}>
                    <legend className="text-sm font-medium text-ink">
                      {q.label} <span className="font-normal text-muted">(pick any)</span>
                    </legend>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {q.options.map((o) => {
                        const on = choices[q.id].includes(o.id);
                        return (
                          <button
                            key={o.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => toggle(q.id, o.id)}
                            className={`flex min-h-9 items-center gap-1 rounded-full px-3 py-1.5 text-sm ${on ? 'bg-primary font-medium text-on-primary' : 'bg-surface text-ink ring-1 ring-line hover:bg-soft'}`}
                          >
                            {on && <Check {...ICON} size={14} />}
                            {o.label}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}

                <label className="block text-sm font-medium text-ink">
                  Anything else? <span className="font-normal text-muted">(optional)</span>
                  <textarea
                    rows={3}
                    maxLength={2000}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Something broken, confusing or great?"
                    className="mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </label>

                <div>
                  <input ref={fileInput} type="file" accept={PICTURE_TYPES.join(',')} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
                  {screenshot ? (
                    <div className="flex items-center gap-3">
                      <img src={screenshot} alt="Your screenshot" className="h-16 w-16 rounded-lg object-cover ring-1 ring-line" />
                      <button type="button" onClick={() => setScreenshot('')} className="text-sm text-link hover:underline">
                        Remove screenshot
                      </button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => fileInput.current?.click()} className="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft">
                      <ImagePlus {...ICON} size={18} />
                      Add a screenshot (optional)
                    </button>
                  )}
                </div>
                <p className="text-xs text-muted">We also send which page you’re on and your browser and screen size, to help us fix things.</p>
                {error && <p className="text-sm text-danger">{error}</p>}
                <button type="submit" disabled={sending} className="w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-50">
                  {sending ? 'Sending…' : 'Send'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
