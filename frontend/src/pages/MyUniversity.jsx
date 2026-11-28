import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { ArrowRight, CalendarCheck, GraduationCap, Lock } from 'lucide-react';
import VerifyEmail from '../components/VerifyEmail';
import ConnectCalendar from '../components/ConnectCalendar';
import { ICON } from '../components/icons';
import { authHeaders } from '../utils/auth';

// Me > University (and step 3 of setup, which can be skipped): everything about your university
// in one place.
//   1. Verify your university email (the Verified student badge, posting, your campus events)
//   2. Your campus events: connected, or how to link your university's calendar (with Connect it)
// onboarding: shown right after setup, with "Skip for now" / "Continue" to the app.
export default function MyUniversity({ onboarding = false, onContinue, onOpenEvents, onUnauthorized }) {
  const [campus, setCampus] = useState(null); // GET /api/campus-events: { university, reason, events }
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(() => {
    axios
      .get('/api/campus-events', { params: { range: 'month' }, headers: authHeaders() })
      .then((res) => setCampus(res.data))
      .catch((err) => err.response?.status === 401 && onUnauthorized?.());
  }, [onUnauthorized]);
  useEffect(load, [load, attempt]);

  const verified = campus && campus.reason !== 'verify';
  const connected = verified && !campus.reason;
  const name = campus?.university?.name || 'your university';

  return (
    <div className="min-h-screen bg-page px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <h1 className="flex items-center gap-2 text-ink">
          <GraduationCap {...ICON} />
          University
        </h1>
        <p className="mt-1 text-muted">Verify your student email, then see your university’s events in Groupites.</p>

        {/* Step 1 */}
        <section aria-labelledby="uni-step-1" className="mt-8">
          <h2 id="uni-step-1" className="flex items-center gap-2 text-h3 text-ink">
            <Step n={1} done={verified} />
            Verify your university email
          </h2>
          <p className="mt-1 text-sm text-muted">You get the Verified student badge, can create posts, and see your university’s events. We email you a 6-digit code (it works for 10 minutes).</p>
          <div className="mt-4">
            <VerifyEmail onVerified={() => setAttempt((n) => n + 1)} onRemoved={() => setAttempt((n) => n + 1)} onUnauthorized={onUnauthorized} />
          </div>
        </section>

        {/* Step 2 */}
        <section aria-labelledby="uni-step-2" className="mt-10">
          <h2 id="uni-step-2" className="flex items-center gap-2 text-h3 text-ink">
            <Step n={2} done={connected} />
            Your campus events
          </h2>
          {!campus && <p className="mt-2 text-sm text-muted">Loading…</p>}
          {campus && !verified && (
            <p className="mt-2 flex items-center gap-2 rounded-2xl bg-surface p-4 text-sm text-muted ring-1 ring-line">
              <Lock {...ICON} size={16} />
              Verify your university email first (step 1), then your university’s events show up here.
            </p>
          )}
          {connected && (
            <div className="mt-3 rounded-2xl bg-surface p-5 ring-1 ring-line">
              <p className="flex items-center gap-2 font-semibold text-ink">
                <CalendarCheck {...ICON} className="text-primary" />
                {name}’s calendar is connected
              </p>
              <p className="mt-1 text-sm text-muted">
                {campus.events.length} upcoming {campus.events.length === 1 ? 'event' : 'events'} in the next 30 days, on the map and in Find › University. Press “Remind me” on any of them.
              </p>
              {onOpenEvents && (
                <button type="button" onClick={onOpenEvents} className="mt-3 flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover">
                  See the events
                  <ArrowRight {...ICON} size={16} />
                </button>
              )}
            </div>
          )}
          {verified && !connected && (
            <>
              <div className="mt-3 rounded-2xl bg-surface p-5 ring-1 ring-line">
                <p className="font-semibold text-ink">How to link {name}’s events</p>
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-ink">
                  <li>Open your university’s events or calendar website (search “{name} events calendar”).</li>
                  <li>Look for a <b>Subscribe</b>, <b>Add to calendar</b>, <b>iCal</b> or <b>RSS</b> button or link.</li>
                  <li>Copy that link. If there isn’t one, copy the events page’s own address instead.</li>
                  <li>Paste it below and press <b>Check link</b>. We show how many events we found and the first few.</li>
                  <li>Press <b>Connect</b>. On your university’s own website it connects straight away; otherwise an admin checks it first, and we tell you in Notifications when it’s ready.</li>
                </ol>
              </div>
              <ConnectCalendar universityName={name} onConnected={() => setAttempt((n) => n + 1)} onUnauthorized={onUnauthorized} />
            </>
          )}
        </section>

        {onboarding && (
          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-soft p-4">
            <p className="text-sm text-ink">{verified ? 'All set. You can change this any time in Me › University.' : 'Not a student, or later? You can do this any time in Me › University.'}</p>
            <button type="button" onClick={onContinue} className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary-hover">
              {verified ? 'Continue' : 'Skip for now'}
              <ArrowRight {...ICON} size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Step({ n, done }) {
  return (
    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${done ? 'bg-primary text-on-primary' : 'bg-soft text-on-soft'}`} aria-label={done ? `Step ${n}, done` : `Step ${n}`}>
      {done ? '✓' : n}
    </span>
  );
}
