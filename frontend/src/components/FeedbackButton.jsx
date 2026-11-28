import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { ImagePlus, MessageSquareHeart, Star, X } from 'lucide-react';
import { ICON } from './icons';
import { authHeaders } from '../utils/auth';
import { PICTURE_TYPES, pictureProblem, resizeImage } from '../utils/images';

// The Feedback tab on every page (logged in or not): what were you doing, what went wrong or what
// you liked, a 1-5 rating and an optional screenshot. Sent with the page and device info.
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

export default function FeedbackButton() {
  const [open, setOpen] = useState(false);
  const [doing, setDoing] = useState('');
  const [message, setMessage] = useState('');
  const [rating, setRating] = useState(0);
  const [screenshot, setScreenshot] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const fileInput = useRef(null);
  const firstField = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    firstField.current?.focus();
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const reset = () => {
    setDoing('');
    setMessage('');
    setRating(0);
    setScreenshot('');
    setError('');
    setSent(false);
  };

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
    if (!rating) return setError('Pick a rating from 1 to 5.');
    if (!doing.trim() && !message.trim()) return setError('Tell us what you were doing or what happened.');
    setSending(true);
    setError('');
    try {
      await axios.post(
        '/api/feedback',
        { doing, message, rating, screenshot: screenshot || undefined, page: window.location.pathname + window.location.hash, device: deviceInfo() },
        { headers: authHeaders() }
      );
      setSent(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send it. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const field = 'mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary';

  return (
    <>
      {/* A tab on the right edge: out of the way of the map controls and the phone tab bar */}
      <button
        type="button"
        onClick={() => {
          reset();
          setOpen(true);
        }}
        aria-haspopup="dialog"
        className="fixed right-0 top-1/2 z-40 flex -translate-y-1/2 items-center gap-1.5 rounded-l-lg bg-primary px-2 py-3 text-xs font-semibold text-on-primary shadow-lg [writing-mode:vertical-rl] hover:bg-primary-hover"
      >
        <MessageSquareHeart {...ICON} size={16} className="rotate-90" />
        Feedback
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-scrim p-0 sm:items-center sm:p-4" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="feedback-title"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="feedback-title" className="text-h3 text-ink">
                Feedback
              </h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-full p-1 text-muted hover:bg-soft">
                <X {...ICON} size={18} />
              </button>
            </div>

            {sent ? (
              <div className="py-6 text-center">
                <p className="text-lg font-semibold text-ink">Thank you!</p>
                <p className="mt-1 text-sm text-muted">We read every message. It really helps.</p>
                <button type="button" onClick={() => setOpen(false)} className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover">
                  Close
                </button>
              </div>
            ) : (
              <form onSubmit={submit} className="mt-3 space-y-4">
                <p className="text-sm text-muted">Something broken, confusing or great? Tell us.</p>
                <label className="block text-sm font-medium text-ink">
                  What were you doing?
                  <textarea ref={firstField} rows={2} maxLength={500} value={doing} onChange={(e) => setDoing(e.target.value)} placeholder="e.g. trying to post a study group" className={field} />
                </label>
                <label className="block text-sm font-medium text-ink">
                  What went wrong, or what did you like?
                  <textarea rows={3} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} className={field} />
                </label>
                <fieldset>
                  <legend className="text-sm font-medium text-ink">How is Groupites so far?</legend>
                  <div role="radiogroup" aria-label="Rating from 1 to 5" className="mt-1 flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={rating === n}
                        aria-label={`${n} out of 5`}
                        onClick={() => setRating(n)}
                        className="rounded p-1 text-primary hover:bg-soft"
                      >
                        <Star {...ICON} size={26} fill={n <= rating ? 'currentColor' : 'none'} />
                      </button>
                    ))}
                  </div>
                </fieldset>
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
                    <button type="button" onClick={() => fileInput.current?.click()} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft">
                      <ImagePlus {...ICON} size={18} />
                      Add a screenshot (optional)
                    </button>
                  )}
                </div>
                <p className="text-xs text-muted">We also send which page you’re on and your browser and screen size, to help us fix things.</p>
                {error && <p className="text-sm text-danger">{error}</p>}
                <button type="submit" disabled={sending} className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-50">
                  {sending ? 'Sending…' : 'Send feedback'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
