import { useEffect, useState } from 'react';
import { LogoMark } from './Logo';
import './Splash.css';

// "Building the name": the full-screen loading screen. The stick figures pop in and the letters
// of "Groupites" drop into place one by one, while a line underneath says what's happening.
// Used on first load (Render's free server can take ~50 s to wake up) and when opening Home.
// With prefers-reduced-motion it's a still logo and the lines just change.
const LINES = ['Waking up the group…', 'Finding people near you…', 'Saving you a spot…'];
const SLOW_MS = 10000; // after this, explain the free server

export default function Splash({ leaving = false, label = 'Loading Groupites' }) {
  const [line, setLine] = useState(0);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const next = setInterval(() => setLine((n) => (n + 1) % LINES.length), 1800);
    const late = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearInterval(next);
      clearTimeout(late);
    };
  }, []);

  return (
    <div className={`gp-splash ${leaving ? 'gp-splash-out' : ''}`} role="status" aria-live="polite" aria-label={label}>
      <div className="gp-splash-inner">
        <LogoMark size={120} className="gp-splash-mark" />
        <p className="gp-splash-word" aria-hidden="true">
          {'Groupites'.split('').map((ch, i) => (
            <span key={i} style={{ '--i': i }}>
              {ch}
            </span>
          ))}
        </p>
        <p className="gp-splash-line" key={line}>
          {LINES[line]}
        </p>
        {slow && <p className="gp-splash-slow">Our free server is waking up, almost there.</p>}
      </div>
    </div>
  );
}
