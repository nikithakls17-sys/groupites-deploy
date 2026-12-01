import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { renderToStaticMarkup } from 'react-dom/server';
import { CalendarDays, Clock, Coffee, ExternalLink, GraduationCap, MapPin, PersonStanding, Users, X } from 'lucide-react';
import StickFigure from './StickFigure';
import VerifiedBadge from './VerifiedBadge';
import InterestedButton from './InterestedButton';
import { LoadError, Loading } from './PageStates';
import { ICON } from './icons';
import { authHeaders } from '../utils/auth';
import { formatEventDate } from '../utils/time';
import { bubbleText, freeText } from '../utils/bubble';
import { draftFromEvent, eventTime } from '../utils/campusDraft';
import { MAP_PITCH, mapStyle } from '../utils/mapStyle';
import './LivingMap.css';
import PlanButton from './PlanButton';
import { safeMap } from '../utils/safeData';

// What the map shows: stick figures (posts + people free now) and campus events. Each can be
// turned off; the choice is remembered on this device.
const SHOW_KEY = 'groupites-map-show';
function loadShow() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SHOW_KEY) || '{}');
    return { people: saved.people !== false, campus: saved.campus !== false };
  } catch {
    return { people: true, campus: true };
  }
}

// Raja's Leaflet map, used when the device can't draw WebGL (very old phones / browsers)
const NearbyMap = lazy(() => import('./NearbyMap'));

const ACTIVITIES = [
  ['coffee', 'Coffee'],
  ['study', 'Study'],
  ['sports', 'Sports'],
  ['food', 'Food'],
  ['walk', 'A walk'],
  ['games', 'Games'],
  ['anything', 'Anything'],
];
const REFRESH_MS = 60 * 1000;
const FLY_ZOOM = 14.2;
const AREA_DELAY_MS = 450; // after the map stops moving, load what's on screen
const MIN_ZOOM = 3;

// Full 3D tilt in town, flat when zoomed out to a state or country (so no straight horizon line)
const pitchFor = (zoom) => (zoom >= 11 ? MAP_PITCH : zoom <= 6 ? 0 : ((zoom - 6) / 5) * MAP_PITCH);

function canDrawWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

const figureSvg = (figure, size) => renderToStaticMarkup(<StickFigure figure={figure} size={size} />);
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const titleOf = (text) => String(text || '').split('\n')[0].slice(0, 90) || 'Untitled post';
const delayFor = (key) => (([...key].reduce((n, c) => n + c.charCodeAt(0), 0) % 12) / 10).toFixed(1); // idle bounces out of step

// One figure with its speech bubble, as a plain element for a map marker
function pinElement(item, onPick) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `lm-pin${item.kind === 'free' ? ' lm-free' : ''}${item.isMine ? ' lm-mine' : ''}`;
  el.style.setProperty('--delay', `${delayFor(item.key)}s`);
  el.dataset.bubble = item.bubble;
  el.setAttribute('aria-label', `${item.kind === 'free' ? 'Free now' : 'Post'} by ${item.name}: ${item.bubble}`);
  el.innerHTML = `<span class="lm-bubble"><span class="lm-bubble-text">${escapeHtml(item.bubble)}</span></span><span class="lm-figure">${figureSvg(item.figure, 58)}</span>`;
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    onPick(item);
  });
  return el;
}

// A campus event from the university calendar: a calendar badge (not a person), labelled "Campus event"
const CAP_SVG = renderToStaticMarkup(<GraduationCap size={20} strokeWidth={2} />);
function campusElement(item, onPick) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'lm-pin lm-campus';
  el.style.setProperty('--delay', `${delayFor(item.key)}s`);
  el.dataset.bubble = item.bubble;
  el.setAttribute('aria-label', `Campus event: ${item.title}`);
  el.innerHTML = `<span class="lm-bubble"><span class="lm-campus-label">Campus event</span><span class="lm-bubble-text">${escapeHtml(item.bubble)}</span></span><span class="lm-campus-badge">${CAP_SVG}</span>`;
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    onPick(item);
  });
  return el;
}

// A crowded spot: a little group of figures with how many there are
function clusterElement(count, onZoom) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'lm-cluster-pin'; // MapLibre positions this element; the inner one animates
  el.setAttribute('aria-label', `${count} posts here. Zoom in`);
  el.innerHTML = `<span class="lm-cluster"><span class="lm-crowd"></span><span class="lm-count">${count}</span></span>`;
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    onZoom();
  });
  return el;
}

export default function LivingMap({ onOpenPost, onEditProfile, onDraftPost, onUnauthorized }) {
  const [webgl] = useState(canDrawWebGL);
  const [data, setData] = useState(null); // GET /api/map
  const [error, setError] = useState(null); // axios error
  const [noLocation, setNoLocation] = useState('');
  const [reloads, setReloads] = useState(0);
  const [card, setCard] = useState(''); // '' = every card
  const [show, setShow] = useState(loadShow); // { people, campus }
  const [picked, setPicked] = useState(null); // the figure clicked: a post or a free person
  const [freeOpen, setFreeOpen] = useState(false);
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const markers = useRef(new Map()); // key -> maplibregl.Marker
  const itemsRef = useRef(new Map()); // key -> item
  const [center, setCenter] = useState(null); // where the map flies to: my city (set once)
  const [area, setArea] = useState(null); // 'w,s,e,n' of the map on screen; null on the first load

  // --- Data ---
  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/map', { params: area ? { bbox: area } : undefined, headers: authHeaders() })
      .then((res) => {
        if (cancelled) return;
        const safe = safeMap(res.data);
        setData(safe);
        setCenter((c) => c || safe.center || null);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        if (err.response?.data?.code === 'NO_LOCATION') return setNoLocation(err.response.data.message);
        setError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [reloads, area, onUnauthorized]);

  const reload = useCallback(() => setReloads((n) => n + 1), []);

  // Fresh figures every minute, and right when the next "I'm free" runs out
  useEffect(() => {
    const every = setInterval(reload, REFRESH_MS);
    const next = (data?.free || []).map((f) => new Date(f.until).getTime() - Date.now()).filter((ms) => ms > 0);
    const soon = next.length ? setTimeout(reload, Math.min(...next) + 500) : null;
    return () => {
      clearInterval(every);
      if (soon) clearTimeout(soon);
    };
  }, [data, reload]);

  const cards = useMemo(() => [...new Set([...(data?.posts || []).map((p) => p.category), ...(data?.campus || []).flatMap((e) => e.cards)])].sort(), [data]);

  const toggleShow = (what) =>
    setShow((now) => {
      const next = { ...now, [what]: !now[what] };
      try {
        window.localStorage.setItem(SHOW_KEY, JSON.stringify(next));
      } catch {
        /* private window: just not remembered */
      }
      return next;
    });

  const items = useMemo(() => {
    if (!data) return [];
    const posts = data.posts
      .filter((p) => !card || p.category === card)
      .map((p) => ({ ...p, kind: 'post', key: `p:${p.id}`, name: p.author.name, figure: p.author.figure, bubble: bubbleText(p) }));
    const free = card
      ? []
      : data.free.map((f) => ({ ...f, kind: 'free', key: `f:${f.userId}`, bubble: f.isMine ? `You: ${freeText(f).replace('Free', 'free')}` : freeText(f) }));
    const campus = (data.campus || [])
      .filter((e) => !card || e.cards.includes(card))
      .map((e) => ({ ...e, kind: 'campus', key: `e:${e.id}`, name: data.university?.short || 'Campus', bubble: e.title }));
    return [...(show.people ? [...posts, ...free] : []), ...(show.campus ? campus : [])];
  }, [data, card, show]);

  // --- The map itself (made once) ---
  useEffect(() => {
    if (!webgl || !mapEl.current || !center || mapRef.current) return undefined;
    const shown = markers.current;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const map = new maplibregl.Map({
      container: mapEl.current,
      style: mapStyle(document.documentElement.dataset.mode === 'dark'),
      center: [center.lng, center.lat],
      zoom: reduceMotion ? FLY_ZOOM : 4,
      pitch: reduceMotion ? MAP_PITCH : 0,
      bearing: reduceMotion ? -17 : 0,
      maxPitch: 70,
      minZoom: MIN_ZOOM,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');

    map.on('load', () => {
      map.addSource('items', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterRadius: 70, clusterMaxZoom: 16 });
      // Invisible: only there so the source is drawn and the HTML figures can follow it
      map.addLayer({ id: 'items-dots', type: 'circle', source: 'items', paint: { 'circle-radius': 1, 'circle-opacity': 0 } });
      map.fire('items:ready');
      if (!reduceMotion) map.flyTo({ center: [center.lng, center.lat], zoom: FLY_ZOOM, pitch: MAP_PITCH, bearing: -17, duration: 2800, essential: true });
    });
    map.on('click', () => setPicked(null));

    // Zooming out flattens the tilt (the cap follows the zoom; tilting by hand still works in town)
    map.on('zoom', () => {
      const cap = Math.max(pitchFor(map.getZoom()), 0);
      if (map.getMaxPitch() !== cap) map.setMaxPitch(cap || 0.01);
    });

    // Once the map stops moving, load the posts and free people in the part that's on screen
    let areaTimer = null;
    map.on('moveend', () => {
      clearTimeout(areaTimer);
      areaTimer = setTimeout(() => {
        const b = map.getBounds();
        const round = (n) => Math.round(n * 1000) / 1000;
        setArea([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map(round).join(','));
      }, AREA_DELAY_MS);
    });

    // Keep one HTML marker per figure or crowd that's on screen; drop the rest
    const sync = () => {
      if (!map.getSource('items')) return;
      const seen = new Set();
      for (const f of map.querySourceFeatures('items')) {
        const props = f.properties;
        const key = props.cluster ? `c:${props.cluster_id}:${props.point_count}` : props.key;
        if (seen.has(key)) continue;
        seen.add(key);
        if (markers.current.has(key)) continue;
        let el;
        if (props.cluster) {
          el = clusterElement(props.point_count, () => {
            map.getSource('items').getClusterExpansionZoom(props.cluster_id).then((zoom) => map.easeTo({ center: f.geometry.coordinates, zoom: zoom + 0.3 }));
          });
          map
            .getSource('items')
            .getClusterLeaves(props.cluster_id, 3, 0)
            .then((leaves) => {
              const crowd = el.querySelector('.lm-crowd');
              if (crowd) {
                crowd.innerHTML = leaves
                  .map((l) => {
                    const it = itemsRef.current.get(l.properties.key);
                    return it?.kind === 'campus' ? `<span class="lm-campus-mini">${CAP_SVG}</span>` : figureSvg(it?.figure, 30);
                  })
                  .join('');
              }
            })
            .catch(() => {});
        } else {
          const item = itemsRef.current.get(key);
          if (!item) continue;
          el = item.kind === 'campus' ? campusElement(item, setPicked) : pinElement(item, setPicked);
        }
        markers.current.set(key, new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(f.geometry.coordinates).addTo(map));
      }
      for (const [key, marker] of markers.current) {
        if (!seen.has(key)) {
          marker.remove();
          markers.current.delete(key);
        }
      }
    };
    let queued = false;
    const syncSoon = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        sync();
      });
    };
    map.on('render', syncSoon);
    map.on('items:changed', syncSoon);

    return () => {
      clearTimeout(areaTimer);
      shown.forEach((m) => m.remove());
      shown.clear();
      map.remove();
      mapRef.current = null;
    };
  }, [webgl, center]);

  // New data or a different card: swap the figures
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return undefined;
    itemsRef.current = new Map(items.map((i) => [i.key, i]));
    const apply = () => {
      // Keep figures whose bubble is the same; redraw the ones that changed (crowds always redraw)
      for (const [key, marker] of markers.current) {
        const item = itemsRef.current.get(key);
        if (!item || key.startsWith('c:') || marker.getElement().dataset.bubble !== item.bubble) {
          marker.remove();
          markers.current.delete(key);
        }
      }
      map.getSource('items')?.setData({
        type: 'FeatureCollection',
        features: items.map((i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [i.lng, i.lat] }, properties: { key: i.key } })),
      });
      map.fire('items:changed');
    };
    if (map.getSource('items')) apply();
    else map.once('items:ready', apply);
    return () => map.off('items:ready', apply);
  }, [items]);

  if (!webgl) {
    return (
      <Suspense fallback={<Loading label="Loading the map…" />}>
        <NearbyMap fullScreen onOpenPost={onOpenPost} onEditProfile={onEditProfile} onUnauthorized={onUnauthorized} />
      </Suspense>
    );
  }
  if (noLocation) {
    return (
      <div className="flex h-full items-center justify-center bg-page p-6">
        <div className="max-w-sm rounded-2xl bg-surface p-6 text-center shadow-sm ring-1 ring-line">
          <MapPin {...ICON} className="mx-auto text-primary" />
          <p className="mt-2 font-medium text-ink">{noLocation}</p>
          <button type="button" onClick={onEditProfile} className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover">
            Add your city
          </button>
        </div>
      </div>
    );
  }
  if (error) return <LoadError error={error} what="the map" onRetry={reload} />;
  if (!data) return <Loading label="Loading the map…" />;

  return (
    <div className="relative h-full w-full overflow-hidden bg-page">
      <div ref={mapEl} className="living-map h-full w-full" role="region" aria-label="Map of posts and people free right now around you" />

      {/* Card filters */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex gap-2 overflow-x-auto p-3" aria-label="Show posts from one card">
        {['', ...cards].map((c) => (
          <button
            key={c || 'all'}
            type="button"
            aria-pressed={card === c}
            onClick={() => setCard(c)}
            className={`pointer-events-auto shrink-0 rounded-full px-3 py-1.5 text-sm font-medium shadow-sm ${card === c ? 'bg-primary text-on-primary' : 'bg-surface text-ink ring-1 ring-line'}`}
          >
            {c || 'All'}
          </button>
        ))}
      </div>

      {/* Show / hide stick figures and campus events */}
      <div className="absolute right-3 top-14 z-10 flex flex-col items-end gap-1.5" role="group" aria-label="What the map shows">
        <ShowToggle on={show.people} onClick={() => toggleShow('people')} icon={PersonStanding} label="People" />
        {Boolean(data.university || data.campus?.length) && (
          <ShowToggle on={show.campus} onClick={() => toggleShow('campus')} icon={GraduationCap} label="Campus events" />
        )}
      </div>

      {!items.length && (
        <div className="absolute inset-x-0 top-16 mx-auto w-fit rounded-full bg-surface px-4 py-2 text-sm text-muted shadow ring-1 ring-line">
          {!show.people && !show.campus ? 'Everything is hidden. Turn on People or Campus events.' : 'No open posts around you yet. Be the first!'}
        </div>
      )}

      {/* I'm free right now */}
      <div className="absolute bottom-4 left-3 z-10 max-w-[calc(100%-5rem)]">
        {freeOpen ? (
          <FreePanel mine={data.mine} onClose={() => setFreeOpen(false)} onChanged={reload} onUnauthorized={onUnauthorized} />
        ) : (
          <button
            type="button"
            onClick={() => setFreeOpen(true)}
            className="flex items-center gap-2 rounded-full bg-[#2f5fa8] px-4 py-2.5 text-sm font-semibold text-white shadow-lg hover:bg-[#284f8c]"
          >
            <Coffee {...ICON} size={18} />
            {data.mine ? freeText(data.mine) : 'I’m free right now'}
          </button>
        )}
      </div>

      {picked?.kind === 'campus' && <CampusCard item={picked} onClose={() => setPicked(null)} onDraftPost={onDraftPost} />}
      {picked && picked.kind !== 'campus' && <PickedCard item={picked} onClose={() => setPicked(null)} onOpenPost={onOpenPost} onUnauthorized={onUnauthorized} />}
    </div>
  );
}

// One on/off switch over the map
function ShowToggle({ on, onClick, icon: Icon, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onClick}
      title={on ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold shadow-sm ring-1 ring-line ${on ? 'bg-surface text-ink' : 'bg-surface/70 text-muted line-through decoration-2'}`}
    >
      <Icon {...ICON} size={15} />
      {label}
      <span className={`ml-0.5 inline-block h-3.5 w-6 rounded-full p-0.5 transition-colors ${on ? 'bg-primary' : 'bg-line'}`} aria-hidden="true">
        <span className={`block h-2.5 w-2.5 rounded-full bg-white transition-transform ${on ? 'translate-x-2.5' : ''}`} />
      </span>
    </button>
  );
}

// The card for a campus event pin
function CampusCard({ item, onClose, onDraftPost }) {
  return (
    <div className="absolute inset-x-3 bottom-20 z-20 mx-auto max-w-sm rounded-2xl bg-surface p-4 shadow-xl ring-1 ring-line sm:bottom-6" role="dialog" aria-label="Campus event">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary">
          <GraduationCap {...ICON} />
        </span>
        <div className="min-w-0 flex-1">
          <span className="rounded-full bg-soft px-2 py-0.5 text-xs font-semibold text-on-soft">Campus event · {item.name}</span>
          <p className="mt-1 font-semibold text-ink">{item.title}</p>
          <p className="mt-1 flex items-center gap-1 text-xs text-muted">
            <CalendarDays {...ICON} size={13} />
            {eventTime(item)}
          </p>
          {item.location && (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
              <MapPin {...ICON} size={13} />
              {item.location}
            </p>
          )}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1 text-muted hover:bg-soft">
          <X {...ICON} size={18} />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => onDraftPost?.(draftFromEvent(item))} className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary-hover">
          <Users {...ICON} size={16} />
          Go together
        </button>
        <PlanButton eventId={item.id} />
        {item.link && (
          <a href={item.link} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-sm font-medium text-link hover:underline">
            <ExternalLink {...ICON} size={14} />
            Official page
          </a>
        )}
      </div>
    </div>
  );
}

// The small card for the figure that was clicked
function PickedCard({ item, onClose, onOpenPost, onUnauthorized }) {
  const close = (
    <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1 text-muted hover:bg-soft">
      <X {...ICON} size={18} />
    </button>
  );
  return (
    <div className="absolute inset-x-3 bottom-20 z-20 mx-auto max-w-sm rounded-2xl bg-surface p-4 shadow-xl ring-1 ring-line sm:bottom-6" role="dialog" aria-label={item.kind === 'post' ? 'Post' : 'Free now'}>
      <div className="flex items-start gap-3">
        <StickFigure figure={item.figure} size={52} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="font-medium text-ink">{item.name}</span>
            <VerifiedBadge verified={item.verified ?? item.author?.verified} demo={Boolean(item.demo ?? item.author?.demo)} showUnverified />
          </div>
          {item.kind === 'post' ? (
            <>
              <p className="mt-0.5 line-clamp-2 text-sm font-semibold text-ink">{titleOf(item.text)}</p>
              <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
                <span className="flex items-center gap-1">
                  <Clock {...ICON} size={13} />
                  {item.eventDate ? formatEventDate(item.eventDate) : 'Time not set'}
                </span>
                <span className="flex items-center gap-1">
                  <Users {...ICON} size={13} />
                  {item.spotsLeft == null ? `${item.interested} interested` : item.spotsLeft === 0 ? 'Full' : `${item.spotsLeft} spot${item.spotsLeft === 1 ? '' : 's'} left`}
                </span>
              </p>
            </>
          ) : (
            <p className="mt-0.5 text-sm text-ink">{freeText(item)}</p>
          )}
        </div>
        {close}
      </div>
      {item.kind === 'post' && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <InterestedButton postId={item.id} isMine={item.isMine} inPerson author={item.author} onUnauthorized={onUnauthorized} />
          <button type="button" onClick={() => onOpenPost({ id: item.id })} className="flex items-center gap-1 text-sm font-medium text-link hover:underline">
            <ExternalLink {...ICON} size={14} />
            Open post
          </button>
        </div>
      )}
    </div>
  );
}

// "I'm free right now": what for, how long, and roughly where
function FreePanel({ mine, onClose, onChanged, onUnauthorized }) {
  const [activity, setActivity] = useState('coffee');
  const [hours, setHours] = useState(2);
  const [useHere, setUseHere] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const where = () =>
    new Promise((resolve) => {
      if (!useHere || !navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => resolve(null), // no permission: their city is used instead
        { timeout: 8000, maximumAge: 5 * 60 * 1000 }
      );
    });

  const go = async () => {
    setBusy(true);
    setError('');
    try {
      const here = await where();
      await axios.post('/api/map/free', { activity, hours, ...(here || {}) }, { headers: authHeaders() });
      onChanged();
      onClose();
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || 'Could not show you as free. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    setBusy(true);
    try {
      await axios.delete('/api/map/free', { headers: authHeaders() });
      onChanged();
      onClose();
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError('Could not turn it off. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const chip = (on) => `rounded-full px-3 py-1 text-sm font-medium ${on ? 'bg-[#2f5fa8] text-white' : 'bg-surface text-ink ring-1 ring-line hover:bg-soft'}`;

  return (
    <div className="w-80 max-w-full rounded-2xl bg-surface p-4 shadow-xl ring-1 ring-line" role="dialog" aria-label="I'm free right now">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-ink">I’m free right now</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1 text-muted hover:bg-soft">
          <X {...ICON} size={18} />
        </button>
      </div>
      {mine && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-soft px-3 py-2 text-sm text-on-soft">
          <span>{freeText(mine)}</span>
          <button type="button" onClick={stop} disabled={busy} className="font-medium text-danger hover:underline">
            Turn off
          </button>
        </div>
      )}
      <p className="mt-3 text-xs font-medium text-muted">Up for</p>
      <div role="radiogroup" aria-label="Up for" className="mt-1 flex flex-wrap gap-1.5">
        {ACTIVITIES.map(([id, label]) => (
          <button key={id} type="button" role="radio" aria-checked={activity === id} onClick={() => setActivity(id)} className={chip(activity === id)}>
            {label}
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs font-medium text-muted">For how long</p>
      <div role="radiogroup" aria-label="For how long" className="mt-1 flex gap-1.5">
        {[1, 2, 3, 4].map((h) => (
          <button key={h} type="button" role="radio" aria-checked={hours === h} onClick={() => setHours(h)} className={chip(hours === h)}>
            {h} h
          </button>
        ))}
      </div>
      <label className="mt-3 flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" checked={useHere} onChange={(e) => setUseHere(e.target.checked)} className="mt-1" />
        <span>
          Use where I am now
          <span className="block text-xs text-muted">Your figure is placed about 200 m away, never at your exact spot. Off: near your city.</span>
        </span>
      </label>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      <button type="button" onClick={go} disabled={busy} className="mt-3 w-full rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-50">
        {busy ? 'One moment…' : mine ? 'Update' : 'Show me on the map'}
      </button>
    </div>
  );
}
