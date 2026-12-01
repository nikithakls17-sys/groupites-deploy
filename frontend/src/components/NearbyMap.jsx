import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import L from 'leaflet';
import { MapPin, MapPinned } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import './NearbyMap.css';
import { FEED_CATEGORIES } from '../data/taxonomy';
import { authHeaders } from '../utils/auth';
import { timeAgo } from '../utils/time';
import { ICON } from './icons';
import { EmptyState, LoadError, Loading } from './PageStates';
import { safeNearby } from '../utils/safeData';

const METERS_PER_MILE = 1609.344;
// Free map pictures from OpenStreetMap; their rules ask for the credit line in the corner
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
// Pins closer than this on screen would overlap (a pin is 32px), so they merge into one cluster
const CLUSTER_PX = 44;

// Leaflet draws lines with real colours, not CSS classes: read the theme's
const themeColor = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const postCount = (n) => `${n} open post${n === 1 ? '' : 's'}`;
const placeName = (place) => place.city || 'Unknown city';

const chipClass = (active) =>
  active
    ? 'rounded-full bg-accent px-3 py-1.5 text-sm font-medium text-on-accent'
    : 'rounded-full bg-surface px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft disabled:opacity-50';

// Groups places whose pins would overlap at the current zoom. The busiest place starts a group
// and takes every other place within CLUSTER_PX of it on screen; then the same with what's left.
// toPoint turns a place into its position on screen.
function clusterPlaces(places, toPoint) {
  const left = places
    .map((place) => ({ place, point: toPoint(place) }))
    .sort((a, b) => b.place.posts.length - a.place.posts.length);
  const groups = [];
  while (left.length > 0) {
    const first = left.shift();
    const group = [first.place];
    for (let i = left.length - 1; i >= 0; i -= 1) {
      if (first.point.distanceTo(left[i].point) < CLUSTER_PX) group.push(left.splice(i, 1)[0].place);
    }
    groups.push(group);
  }
  return groups;
}

// Several places shown as one, for a cluster that can't be zoomed apart any more
const mergePlaces = (group) => ({
  city: group.map(placeName).join(', '),
  state: '',
  milesAway: Math.min(...group.map((p) => p.milesAway)),
  posts: group.flatMap((p) => p.posts).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
});

// One city's posts, inside its pin's pop-up. Narrower and shorter on phones, where the map is
// smaller, so the whole pop-up fits inside it.
function PlacePosts({ place, onOpenPost }) {
  return (
    <div className="w-52 sm:w-60">
      <p className="text-sm font-semibold text-ink">
        {place.city || 'Unknown city'}
        {place.state ? `, ${place.state}` : ''}
      </p>
      <p className="text-xs text-muted">
        {place.milesAway === 0 ? 'Your area' : `${place.milesAway} mi away`} · {postCount(place.posts.length)}
      </p>
      <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto sm:max-h-52">
        {place.posts.map((post) => (
          <li key={post.id}>
            <button
              type="button"
              onClick={() => onOpenPost(post)}
              className="flex w-full gap-2 rounded-lg p-2 text-left hover:bg-soft"
            >
              {post.picture && <img src={post.picture} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover" />}
              <span className="min-w-0">
                <span className="block text-xs text-muted">
                  {post.author.name || 'Unnamed user'} · {post.category} · {timeAgo(post.createdAt)}
                </span>
                <span className="line-clamp-2 break-words text-sm text-ink">{post.snippet || 'Shared a picture'}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Map of open posts near my city (backend/routes/nearby.js): one pin per city, nearby pins merged
// into numbered clusters when zoomed out, and buttons to show one card's posts.
// Leaflet owns the map element; React only renders what's inside the open pop-up.
// onRetry: also called on "Try again" (Home reloads its greeting too)
// fullScreen: the map fills its container (Home); the title and card filters float on top of it and
// the city buttons become a strip along the bottom. Scrolling zooms the map there.
export default function NearbyMap({ onOpenPost, onOpenCards, onEditProfile, onUnauthorized, onRetry, fullScreen = false }) {
  const [data, setData] = useState(null); // null until loaded; kept while another card loads
  const [category, setCategory] = useState(''); // '' = every card
  const [loadingCategory, setLoadingCategory] = useState(false);
  const [loadError, setLoadError] = useState(null); // the first load failed (an axios error)
  const [attempt, setAttempt] = useState(0); // "Try again" bumps this to load again
  const [filterError, setFilterError] = useState('');
  const [noLocation, setNoLocation] = useState('');
  const [selected, setSelected] = useState(null); // the place whose pop-up is open
  const mapEl = useRef(null);
  const map = useRef(null);
  const pins = useRef(null); // the layer holding the pins, redrawn on zoom and on a new filter
  const places = useRef([]); // what the pins are drawn from (read by Leaflet's zoom event)
  const popup = useRef(null);
  const [popupEl] = useState(() => document.createElement('div'));

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/nearby', { params: { category: category || undefined }, headers: authHeaders() })
      .then((res) => {
        if (cancelled) return;
        setData(safeNearby(res.data));
        setFilterError('');
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        if (err.response?.data?.code === 'NO_LOCATION') setNoLocation(err.response.data.message);
        else if (category) setFilterError(`Could not load ${category} posts. Please try again.`);
        else setLoadError(err);
      })
      .finally(() => {
        if (!cancelled) setLoadingCategory(false);
      });
    return () => {
      cancelled = true;
    };
  }, [category, onUnauthorized, attempt]);

  const pickCategory = (next) => {
    if (next === category) return;
    setLoadingCategory(true);
    setCategory(next);
  };

  // Opens a city's pop-up, from its pin or from its button under the map
  const openPlace = useCallback((place) => {
    if (!map.current) return;
    setSelected(place);
    popup.current.setLatLng([place.lat, place.lng]).openOn(map.current);
  }, []);

  // Draws the pins for the current zoom: a place on its own, or a numbered cluster for places
  // that would overlap. Clicking a cluster zooms in until its places separate.
  const drawPins = useCallback(() => {
    const leaflet = map.current;
    if (!leaflet || !pins.current) return;
    pins.current.clearLayers();
    clusterPlaces(places.current, (p) => leaflet.latLngToLayerPoint([p.lat, p.lng])).forEach((group) => {
      const total = group.reduce((sum, p) => sum + p.posts.length, 0);
      if (group.length === 1) {
        const [place] = group;
        L.marker([place.lat, place.lng], {
          icon: L.divIcon({ className: 'nearby-pin', html: String(total), iconSize: [32, 32] }),
          title: `${placeName(place)}: ${postCount(total)}`,
          alt: `${placeName(place)}: ${postCount(total)}`,
        })
          .on('click', () => openPlace(place))
          .addTo(pins.current);
        return;
      }
      const lat = group.reduce((sum, p) => sum + p.lat, 0) / group.length;
      const lng = group.reduce((sum, p) => sum + p.lng, 0) / group.length;
      const label = `${group.length} cities (${group.map(placeName).join(', ')}): ${postCount(total)}. Zoom in to see each city`;
      L.marker([lat, lng], {
        icon: L.divIcon({ className: 'nearby-pin nearby-cluster', html: String(total), iconSize: [40, 40] }),
        title: label,
        alt: label,
      })
        .on('click', () => {
          // Already as close as the map goes: show all their posts in one pop-up
          if (leaflet.getZoom() >= leaflet.getMaxZoom()) return openPlace({ ...mergePlaces(group), lat, lng });
          leaflet.fitBounds(L.latLngBounds(group.map((p) => [p.lat, p.lng])), { padding: [60, 60] });
        })
        .addTo(pins.current);
    });
  }, [openPlace]);

  // The map itself, made once per centre (a new card filter keeps it, and its zoom)
  const centerLat = data?.center.lat;
  const centerLng = data?.center.lng;
  const radiusMiles = data?.radiusMiles;
  useEffect(() => {
    if (centerLat === undefined || !mapEl.current) return;
    // One finger on a phone scrolls the page; pinch zooms the map. A full-screen map has no page
    // to scroll, so it drags and zooms with the wheel too.
    const leaflet = L.map(mapEl.current, { scrollWheelZoom: fullScreen, dragging: fullScreen || !L.Browser.mobile, maxZoom: 18, zoomControl: !fullScreen });
    // Full screen: the title panel covers the top-left, so the zoom buttons go bottom-right
    if (fullScreen) L.control.zoom({ position: 'bottomright' }).addTo(leaflet);
    map.current = leaflet;
    L.tileLayer(TILE_URL, { maxZoom: 18, attribution: ATTRIBUTION }).addTo(leaflet);

    const primary = themeColor('--primary');
    const center = [centerLat, centerLng];
    const radius = radiusMiles * METERS_PER_MILE;
    // The circle's edges come from the centre, not the circle: Leaflet can't measure a layer
    // before the map has a view
    leaflet.fitBounds(L.latLng(center).toBounds(radius * 2));
    L.circle(center, { radius, color: primary, weight: 1.5, fillColor: primary, fillOpacity: 0.06, interactive: false }).addTo(leaflet);
    L.circleMarker(center, { radius: 5, color: primary, fillColor: primary, fillOpacity: 1, interactive: false }).addTo(leaflet);

    popup.current = L.popup({ maxWidth: 280, minWidth: 200, offset: [0, -14], autoPanPadding: [16, 16] }).setContent(
      popupEl
    );
    pins.current = L.layerGroup().addTo(leaflet);
    leaflet.on('zoomend', drawPins);
    leaflet.on('popupclose', () => setSelected(null));
    // The pop-up is narrower on phones: measure it again when the screen turns or resizes
    leaflet.on('resize', () => popup.current.isOpen() && popup.current.update());
    drawPins();

    return () => {
      leaflet.remove();
      map.current = null;
      pins.current = null;
    };
  }, [centerLat, centerLng, radiusMiles, popupEl, drawPins, fullScreen]);

  // New posts (first load or another card picked): close any pop-up and redraw the pins
  useEffect(() => {
    places.current = data?.places || [];
    map.current?.closePopup();
    drawPins();
  }, [data, drawPins]);

  // Leaflet measured the pop-up before React filled it in: measure again
  useEffect(() => {
    if (selected) popup.current?.update();
  }, [selected]);

  // Full screen: messages sit centred where the map would be
  const centred = (node) => (fullScreen ? <div className="flex h-full items-center justify-center p-6"><div className="w-full max-w-md">{node}</div></div> : node);

  if (noLocation) {
    return centred(
      <EmptyState icon={MapPin} title={noLocation} action={{ label: 'Add your city', onClick: onEditProfile }}>
        The map shows open posts within 100 miles of your city.
      </EmptyState>
    );
  }
  if (loadError) {
    return centred(
      <LoadError
        error={loadError}
        what="posts near you"
        onRetry={() => {
          setLoadError(null);
          setAttempt((n) => n + 1);
          onRetry?.();
        }}
      />
    );
  }
  if (!data) return centred(<Loading label="Loading the map…" />);

  const total = data.places.reduce((sum, p) => sum + p.posts.length, 0);
  const allCount = Object.values(data.categories).reduce((sum, n) => sum + n, 0);
  const shownCategories = FEED_CATEGORIES.filter((c) => data.categories[c.name] > 0); // in card order
  const where = `within ${data.radiusMiles} miles of ${data.center.city || 'your city'}`;

  if (fullScreen) {
    return (
      <div className="relative isolate h-full overflow-hidden">
        <div ref={mapEl} className="nearby-map absolute inset-0" role="region" aria-label="Map of open posts near you" />

        {/* Title and card filters float over the top of the map */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[1000] p-3 sm:p-4">
          <div className="pointer-events-auto max-w-3xl rounded-2xl bg-surface/95 p-4 shadow-lg ring-1 ring-line backdrop-blur">
            <h1 className="text-h3 text-ink">Happening near you</h1>
            <p className="mt-0.5 text-sm text-muted">
              {allCount > 0
                ? `${postCount(total)}${data.category ? ` in ${data.category}` : ''} in ${data.places.length} ${data.places.length === 1 ? 'city' : 'cities'} ${where}. Tap a pin to see them.`
                : `Nothing posted ${where} yet.`}
            </p>
            {allCount > 0 && (
              <div role="group" aria-label="Show posts from one card" className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
                <button type="button" onClick={() => pickCategory('')} disabled={loadingCategory} aria-pressed={category === ''} className={`shrink-0 ${chipClass(category === '')}`}>
                  All · {allCount}
                </button>
                {shownCategories.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => pickCategory(c.name)}
                    disabled={loadingCategory}
                    aria-pressed={category === c.name}
                    className={`shrink-0 ${chipClass(category === c.name)}`}
                  >
                    {c.name} · {data.categories[c.name]}
                  </button>
                ))}
              </div>
            )}
            {allCount === 0 && onOpenCards && (
              <button type="button" onClick={onOpenCards} className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover">
                Share a post
              </button>
            )}
            {filterError && <p className="mt-2 text-sm text-danger">{filterError}</p>}
          </div>
        </div>

        {/* Pins of nearby cities can overlap, so each city also gets a button along the bottom */}
        {data.places.length > 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1000] p-3 sm:p-4">
            <ul className="pointer-events-auto flex gap-2 overflow-x-auto pb-1" aria-label="Cities on the map">
              {data.places.map((place, i) => (
                <li key={`${place.city}|${place.state}|${i}`} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => openPlace(place)}
                    className="flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm text-ink shadow-md ring-1 ring-line hover:bg-soft"
                  >
                    <MapPin {...ICON} size={16} className="text-primary" />
                    {placeName(place)} · {place.posts.length}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {selected && createPortal(<PlacePosts place={selected} onOpenPost={onOpenPost} />, popupEl)}
      </div>
    );
  }

  return (
    <>
      {allCount > 0 && (
        <p className="mt-1 text-muted">
          {`${postCount(total)}${data.category ? ` in ${data.category}` : ''} in ${data.places.length} ${data.places.length === 1 ? 'city' : 'cities'} ${where}. Tap a pin or a city below to see them.`}
        </p>
      )}

      {/* Show one card's pins; only cards with open posts nearby get a button */}
      {allCount > 0 && (
        <div role="group" aria-label="Show posts from one card" className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => pickCategory('')}
            disabled={loadingCategory}
            aria-pressed={category === ''}
            className={chipClass(category === '')}
          >
            All · {allCount}
          </button>
          {shownCategories.map((c) => (
            <button
              key={c.name}
              type="button"
              onClick={() => pickCategory(c.name)}
              disabled={loadingCategory}
              aria-pressed={category === c.name}
              className={chipClass(category === c.name)}
            >
              {c.name} · {data.categories[c.name]}
            </button>
          ))}
        </div>
      )}
      {filterError && <p className="mt-2 text-sm text-danger">{filterError}</p>}

      {/* isolate keeps Leaflet's layers under the phone top bar and menu */}
      <div className="mt-4 isolate overflow-hidden rounded-2xl ring-1 ring-line">
        <div ref={mapEl} className="nearby-map h-80 sm:h-96" role="region" aria-label="Map of open posts near you" />
      </div>
      {/* Nearby cities' pins can sit on top of each other, so each city also gets a button */}
      {data.places.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Cities on the map">
          {data.places.map((place, i) => (
            <li key={`${place.city}|${place.state}|${i}`}>
              <button
                type="button"
                onClick={() => openPlace(place)}
                className="flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm text-ink ring-1 ring-line hover:bg-soft"
              >
                <MapPin {...ICON} size={16} className="text-primary" />
                {placeName(place)} · {place.posts.length}
              </button>
            </li>
          ))}
        </ul>
      )}
      {/* Nothing nearby yet: the map still shows your area, with a way to start things off */}
      {allCount === 0 && (
        <EmptyState
          icon={MapPinned}
          title="Nothing happening near you yet"
          action={onOpenCards && { label: 'Share a post', onClick: onOpenCards }}
        >
          {`Open posts from people ${where} will show up here. Share one in a card to get things started.`}
        </EmptyState>
      )}
      {selected && createPortal(<PlacePosts place={selected} onOpenPost={onOpenPost} />, popupEl)}
    </>
  );
}
