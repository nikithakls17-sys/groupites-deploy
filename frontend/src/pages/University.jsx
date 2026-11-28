import { useEffect, useState } from 'react';
import axios from 'axios';
import { CalendarDays, ExternalLink, GraduationCap, MapPin, MessageCircle, Sparkles, Users } from 'lucide-react';
import StickFigure from '../components/StickFigure';
import VerifiedBadge from '../components/VerifiedBadge';
import { ICON } from '../components/icons';
import { LoadError, Loading } from '../components/PageStates';
import { authHeaders } from '../utils/auth';
import { draftFromEvent, eventTime } from '../utils/campusDraft';
import { UniversityFeed } from './Find';
import ConnectCalendar from '../components/ConnectCalendar';
import PlanButton from '../components/PlanButton';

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
  const [view, setView] = useState('events'); // 'events' | 'together'
  const [planEvent, setPlanEvent] = useState(null); // Go together for one event: { id, title }
  const [plans, setPlans] = useState(null); // GET /api/campus-events/together
  const [plansError, setPlansError] = useState(null);

  useEffect(() => {
    if (view !== 'together') return undefined;
    let cancelled = false;
    setPlans(null);
    axios
      .get('/api/campus-events/together', { params: planEvent ? { event: planEvent.id } : {}, headers: authHeaders() })
      .then((res) => {
        if (cancelled) return;
        setPlans(res.data.plans);
        setPlansError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setPlansError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [view, planEvent, attempt, onUnauthorized]);

  const showPlans = (event) => {
    setPlanEvent(event ? { id: event.id, title: event.title } : null);
    setView('together');
  };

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
  const connected = Boolean(data?.university) && !data?.reason; // its calendar is connected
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
          <ConnectCalendar universityName={data?.university?.name} onConnected={() => setAttempt((n) => n + 1)} onUnauthorized={onUnauthorized} />
        )}

        {connected && (
          <div role="tablist" aria-label="Campus" className="mt-6 inline-flex rounded-full bg-surface p-1 ring-1 ring-line">
            {[
              ['events', 'Events', CalendarDays],
              ['together', 'Go together', Users],
            ].map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={view === id}
                onClick={() => (id === 'together' ? showPlans(null) : setView('events'))}
                className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold ${view === id ? 'bg-primary text-on-primary' : 'text-ink hover:bg-soft'}`}
              >
                <Icon {...ICON} size={16} />
                {label}
              </button>
            ))}
          </div>
        )}

        {view === 'together' && connected && (
          <GoTogether
            plans={plans}
            error={plansError}
            event={planEvent}
            onAll={() => showPlans(null)}
            onRetry={() => setAttempt((n) => n + 1)}
            onOpenPost={onOpenPost}
            onBrowse={() => setView('events')}
          />
        )}

        {view === 'events' && connected && (
          <>
            <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="When">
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
        {view === 'events' && connected && events.length === 0 && <p className="mt-6 text-sm text-muted">Nothing on the calendar {range === 'week' ? 'this week' : 'this month'}{card ? ` for ${card}` : ''}.</p>}

        {view === 'events' && (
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
                  Go together
                </button>
                <PlanButton eventId={e.id} onUnauthorized={onUnauthorized} />
                {e.plans > 0 && (
                  <button type="button" onClick={() => showPlans(e)} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-semibold text-link hover:bg-soft">
                    <MessageCircle {...ICON} size={14} />
                    {e.plans === 1 ? '1 plan to go together' : `${e.plans} plans to go together`}
                  </button>
                )}
                {e.link && (
                  <a href={e.link} target="_blank" rel="noopener noreferrer" className="flex min-h-9 items-center gap-1 px-1 text-sm font-medium text-link hover:underline">
                    <ExternalLink {...ICON} size={14} />
                    Official page
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
        )}
        {view === 'events' && events.length > PREVIEW && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-3 text-sm font-medium text-link hover:underline">
            {showAll ? 'Show fewer' : `Show all ${events.length}`}
          </button>
        )}

        {view === 'events' && <UniversityFeed onOpenPost={onOpenPost} onUnauthorized={onUnauthorized} />}
      </div>
    </div>
  );
}

// "Go together": classmates' posts planning to go to a campus event. Opening one shows the post,
// where "I'm interested" adds you to its group chat to plan the details.
function GoTogether({ plans, error, event, onAll, onRetry, onOpenPost, onBrowse }) {
  if (error) return <LoadError error={error} what="plans" onRetry={onRetry} />;
  if (!plans) return <Loading label="Loading plans…" />;
  return (
    <section aria-label="Going together" className="mt-4">
      <p className="text-sm text-muted">
        {event ? (
          <>
            Plans for <span className="font-semibold text-ink">{event.title}</span> ·{' '}
            <button type="button" onClick={onAll} className="font-medium text-link hover:underline">
              see all plans
            </button>
          </>
        ) : (
          'Classmates going to campus events. Say you’re interested to join the group chat and plan it together.'
        )}
      </p>
      {plans.length === 0 && (
        <div className="mt-4 rounded-2xl bg-surface p-5 text-sm ring-1 ring-line">
          <p className="font-medium text-ink">No plans yet</p>
          <p className="mt-1 text-muted">Pick an event and press “Go together” to ask classmates to come with you.</p>
          <button type="button" onClick={onBrowse} className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover">
            Browse events
          </button>
        </div>
      )}
      <ul className="mt-4 space-y-3">
        {plans.map((p) => {
          const spots = p.peopleNeededMax || p.peopleNeededMin;
          return (
            <li key={p.id}>
              <button type="button" onClick={() => onOpenPost(p)} className="block w-full rounded-2xl bg-surface p-4 text-left shadow-sm ring-1 ring-line hover:ring-primary">
                <span className="flex items-center gap-2 text-xs font-semibold text-on-soft">
                  <span className="flex items-center gap-1 rounded-full bg-soft px-2 py-0.5">
                    <GraduationCap {...ICON} size={12} />
                    {p.campusEvent.title}
                  </span>
                  <span className="font-normal text-muted">{eventTime(p.campusEvent)}</span>
                </span>
                <span className="mt-3 flex items-center gap-2">
                  <StickFigure figure={p.author?.figure} size={32} />
                  <span className="font-medium text-ink">{p.author?.name || 'Someone'}</span>
                  {p.author && <VerifiedBadge verified={p.author.verified} demo={p.author.demo} />}
                </span>
                {p.text && <span className="mt-2 line-clamp-3 block whitespace-pre-wrap text-sm text-ink">{p.text}</span>}
                <span className="mt-3 flex items-center gap-1 text-sm font-semibold text-link">
                  <MessageCircle {...ICON} size={14} />
                  Join the plan & chat{spots ? ` · looking for ${spots}` : ''}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
