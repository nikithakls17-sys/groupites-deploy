import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, ChevronUp, X } from 'lucide-react';
import { ICON } from './icons';
import { LogoMark } from './Logo';
import './Tour.css';

// The first-time walkthrough. It opens each page for you, dims everything around it and explains
// it in a sentence or two. It never asks you to tap or fill anything in and never blocks the page
// (clicks go through): on desktop the tip sits on the dimmed side menu, on phones the page gets room
// to scroll above it, and "Hide" shrinks it to a small pill. Skip or Esc ends it any time.
// Replay it from Settings or the About page.
//   onNavigate(page): open that page;  onClose(finished): the tour ended (finished or skipped)
export const TOUR_STEPS = [
  { page: 'profile', title: 'Your profile', text: 'This is you: your name, photo-free stick figure and where you are.' },
  { page: 'interests', title: 'Skills & interests', text: 'Add what you’re into or good at. We use it to show you plans that fit.' },
  {
    page: 'myuniversity',
    title: 'Your university',
    text: 'Verify your school email to post and get the badge, and see your campus events here. If your school isn’t connected yet, you can link its calendar.',
  },
  { page: 'cards', title: 'Cards', text: 'Browse by category to see what people are planning and making.' },
  { page: 'home', title: 'The map', text: 'Or see what’s happening around you on the map. Tap anything that looks fun.' },
];
export const START_TOUR = 'groupites:tour';
export const startTour = () => window.dispatchEvent(new Event(START_TOUR));

// The page area to light up: everything except the menu and bars, kept inside the screen
function pageArea() {
  const main = document.querySelector('main');
  if (!main) return null;
  const r = main.getBoundingClientRect();
  const bottomBar = document.querySelector('nav[aria-label="Main"].fixed');
  const bottom = bottomBar && getComputedStyle(bottomBar).display !== 'none' ? bottomBar.getBoundingClientRect().top : window.innerHeight;
  const top = Math.max(r.top, 0);
  return { left: Math.max(r.left, 0), top, width: Math.min(r.right, window.innerWidth) - Math.max(r.left, 0), height: Math.max(0, Math.min(r.bottom, bottom) - top) };
}

export default function Tour({ onNavigate, onClose }) {
  const [step, setStep] = useState(0); // TOUR_STEPS.length = the last "You're all set!" screen
  const [area, setArea] = useState(null);
  const [small, setSmall] = useState(false); // shrunk to a pill so nothing is covered
  const next = useRef(null);
  const card = useRef(null);
  const last = step === TOUR_STEPS.length;
  // Desktop: the side menu is dimmed, so the tip sits there instead of on top of the page
  const side = area && area.left >= 200 ? area.left : 0;

  // Phones (no side menu): give the page room at the bottom so everything can scroll above the tip
  useEffect(() => {
    const main = document.querySelector('main');
    if (!main || side || last) return undefined;
    const before = main.style.paddingBottom;
    const fit = () => {
      main.style.paddingBottom = `${(card.current?.offsetHeight || 0) + 96}px`;
    };
    fit();
    const watch = typeof ResizeObserver !== 'undefined' && card.current ? new ResizeObserver(fit) : null;
    if (watch) watch.observe(card.current);
    return () => {
      watch?.disconnect();
      main.style.paddingBottom = before;
    };
  }, [side, last, small]);

  // Open the page for this step
  useEffect(() => {
    if (!last) onNavigate(TOUR_STEPS[step].page);
    next.current?.focus();
  }, [step, last, onNavigate]);

  // Follow the page area (pages load, the window resizes, the page scrolls)
  useEffect(() => {
    let frame;
    const follow = () => {
      const a = last ? null : pageArea();
      setArea((old) => (old && a && Math.abs(old.left - a.left) + Math.abs(old.top - a.top) + Math.abs(old.width - a.width) + Math.abs(old.height - a.height) < 1 ? old : a));
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [last]);

  // Esc skips; arrow keys move
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose(false);
      else if (e.key === 'ArrowRight' && !last) setStep((s) => s + 1);
      else if (e.key === 'ArrowLeft' && step > 0) setStep((s) => s - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, last, step]);

  const s = TOUR_STEPS[step];
  return (
    <div className="gp-tour" aria-live="polite">
      {area && !last ? (
        <div className="gp-tour-spot" style={{ left: area.left, top: area.top, width: area.width, height: area.height }} aria-hidden="true" />
      ) : (
        <div className="gp-tour-dim" aria-hidden="true" />
      )}
      {small && !last ? (
        <button
          type="button"
          onClick={() => setSmall(false)}
          className="gp-tour-pill"
          style={side ? { left: 12, right: 'auto', width: side - 24 } : undefined}
          aria-label={`Show the tour tip: ${s.title}, step ${step + 1} of ${TOUR_STEPS.length}`}
        >
          <span className="min-w-0 flex-1 truncate text-left">
            Tour {step + 1} of {TOUR_STEPS.length}: {s.title}
          </span>
          <ChevronUp {...ICON} size={16} />
        </button>
      ) : (
        <div
          ref={card}
          role="dialog"
          aria-labelledby="tour-title"
          aria-describedby="tour-text"
          className={`gp-tour-card ${last ? 'gp-tour-card-center' : ''} ${side && !last ? 'gp-tour-card-side' : ''}`}
          style={side && !last ? { width: side - 24 } : undefined}
        >
        {last ? (
          <>
            <LogoMark size={56} className="mx-auto" />
            <h2 id="tour-title" className="mt-3 text-center text-h3 text-ink">
              You’re all set!
            </h2>
            <p id="tour-text" className="mt-1 text-center text-sm text-muted">
              Explore, post and join plans. You can replay this tour from Settings or the About page.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button type="button" onClick={() => setStep(step - 1)} className="gp-tour-quiet">
                <ArrowLeft {...ICON} size={16} />
                Back
              </button>
              <button ref={next} type="button" onClick={() => onClose(true)} className="gp-tour-primary">
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                {step + 1} of {TOUR_STEPS.length}
              </p>
              <span className="-mr-1 -mt-1 flex">
                <button type="button" onClick={() => setSmall(true)} aria-label="Hide the tip" title="Hide the tip" className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-soft">
                  <ChevronDown {...ICON} size={16} />
                </button>
                <button type="button" onClick={() => onClose(false)} aria-label="Skip the tour" title="Skip the tour" className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-soft">
                  <X {...ICON} size={16} />
                </button>
              </span>
            </div>
            <h2 id="tour-title" className="mt-1 text-lg font-semibold text-ink">
              {s.title}
            </h2>
            <p id="tour-text" className="mt-1 text-sm text-ink">
              {s.text}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={() => onClose(false)} className="text-sm font-medium text-muted hover:text-ink hover:underline">
                Skip
              </button>
              <span className="flex gap-2">
                {step > 0 && (
                  <button type="button" onClick={() => setStep(step - 1)} className="gp-tour-quiet">
                    <ArrowLeft {...ICON} size={16} />
                    Back
                  </button>
                )}
                <button ref={next} type="button" onClick={() => setStep(step + 1)} className="gp-tour-primary">
                  Next
                  <ArrowRight {...ICON} size={16} />
                </button>
              </span>
            </div>
            <div className="mt-3 flex justify-center gap-1.5" aria-hidden="true">
              {TOUR_STEPS.map((x, i) => (
                <span key={x.page} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-5 bg-primary' : 'w-1.5 bg-line'}`} />
              ))}
            </div>
          </>
        )}
        </div>
      )}
    </div>
  );
}
