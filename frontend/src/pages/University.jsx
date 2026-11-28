import { useEffect, useState } from 'react';
import axios from 'axios';
import { CalendarDays, ExternalLink, GraduationCap, MapPin, Sparkles, Users } from 'lucide-react';
import { ICON } from '../components/icons';
import { LoadError, Loading } from '../components/PageStates';
import { authHeaders } from '../utils/auth';
import { draftFromEvent, eventTime } from '../utils/campusDraft';
import { UniversityFeed } from './Find';

const RANGES = [
  ['week', 'This week'],
  ['month', 'This month'],
];
const PREVIEW = 30;

// Find > University: "Happening at UCM" from the university's public calendar (only for students
// verified there), events that fit my skills first, then my classmates' posts.
export default function University({ onDraftPost, onOpenPost, onVerify, onUnauthorized }) {
  const [range, setRange] = useState('week');
  const [card, setCard] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/campus-events', { params: { range, ...(card && { card }) }, headers: authHeaders() })
      .then((res) => {
        if (cancelled) return;
        setData(res.data);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [range, card, attempt, onUnauthorized]);

  const chip = (on) =>
    on ? 'rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-on-primary' : 'rounded-full bg-surface px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft';
  const name = data?.university?.short || data?.university?.name || 'your university';
  const events = data?.events || [];
  const shown = showAll ? events : events.slice(0, PREVIEW);

  return (
    <div className="min-h-screen bg-page px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <h1 className="flex items-center gap-2 text-ink">
          <GraduationCap {...ICON} />
          Happening at {name}
        </h1>
        <p className="mt-1 text-base text-muted">From {data?.university?.name || 'your university'}’s official calendar. Events that fit your interests come first.</p>

        {data?.reason === 'verify' && (
          <div className="mt-6 rounded-2xl bg-surface p-5 ring-1 ring-line">
            <p className="font-medium text-ink">Verify your university email to see campus events</p>
            <p className="mt-1 text-sm text-muted">Only verified students see their own university’s calendar.</p>
            <button type="button" onClick={onVerify} className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover">
              Verify my email
            </button>
          </div>
        )}
        {data?.reason === 'no-calendar' && (
          <p className="mt-6 rounded-2xl bg-surface p-5 text-sm text-muted ring-1 ring-line">Your university’s calendar isn’t connected yet. Ask an admin to add it.</p>
        )}

        {data?.university && (
          <>
            <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="When">
              {RANGES.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={range === id} onClick={() => setRange(id)} className={chip(range === id)}>
                  {label}
                </button>
              ))}
            </div>
            {data.cards?.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Card">
                {['', ...data.cards].map((c) => (
                  <button key={c || 'all'} type="button" aria-pressed={card === c} onClick={() => setCard(c)} className={chip(card === c)}>
                    {c || 'All cards'}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {error && <LoadError error={error} what="campus events" onRetry={() => setAttempt((n) => n + 1)} />}
        {!data && !error && <Loading label="Loading campus events…" />}
        {data?.university && events.length === 0 && <p className="mt-6 text-sm text-muted">Nothing on the calendar {range === 'week' ? 'this week' : 'this month'}{card ? ` for ${card}` : ''}.</p>}

        <ul aria-label="Campus events" className="mt-4 space-y-3">
          {shown.map((e) => (
            <li key={e.id} className={`rounded-2xl bg-surface p-4 shadow-sm ${e.fits ? 'ring-2 ring-primary' : 'ring-1 ring-line'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-soft px-2 py-0.5 text-xs font-semibold text-on-soft">Campus event</span>
                {e.fits && (
                  <span className="flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-on-primary" title={e.why}>
                    <Sparkles {...ICON} size={12} />
                    Fits your interests
                  </span>
                )}
                {e.cards.map((c) => (
                  <span key={c} className="rounded-full px-2 py-0.5 text-xs text-muted ring-1 ring-line">
                    {c}
                  </span>
                ))}
              </div>
              <h2 className="mt-2 text-lg font-semibold text-ink">{e.title}</h2>
              <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                <span className="flex items-center gap-1">
                  <CalendarDays {...ICON} size={14} />
                  {eventTime(e)}
                </span>
                {e.location && (
                  <span className="flex items-center gap-1">
                    <MapPin {...ICON} size={14} />
                    {e.location}
                  </span>
                )}
              </p>
              {e.fits && <p className="mt-1 text-xs text-primary">{e.why}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onDraftPost(draftFromEvent(e))}
                  className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary-hover"
                >
                  <Users {...ICON} size={16} />
                  Find people to go with
                </button>
                {e.link && (
                  <a href={e.link} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-sm font-medium text-link hover:underline">
                    <ExternalLink {...ICON} size={14} />
                    Official page
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
        {events.length > PREVIEW && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-3 text-sm font-medium text-link hover:underline">
            {showAll ? 'Show fewer' : `Show all ${events.length}`}
          </button>
        )}

        <UniversityFeed onOpenPost={onOpenPost} onUnauthorized={onUnauthorized} />
      </div>
    </div>
  );
}
