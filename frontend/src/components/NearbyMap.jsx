import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import L from 'leaflet';
import { MapPin } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import './NearbyMap.css';
import { authHeaders } from '../utils/auth';
import { timeAgo } from '../utils/time';
import { ICON } from './icons';

const METERS_PER_MILE = 1609.344;
// Free map pictures from OpenStreetMap; their rules ask for the credit line in the corner
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// Leaflet draws lines with real colours, not CSS classes: read the theme's
const themeColor = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const postCount = (n) => `${n} open post${n === 1 ? '' : 's'}`;

// One city's posts, inside its pin's pop-up
function PlacePosts({ place, onOpenPost }) {
  return (
    <div className="w-60">
      <p className="text-sm font-semibold text-ink">
        {place.city || 'Unknown city'}
        {place.state ? `, ${place.state}` : ''}
      </p>
      <p className="text-xs text-muted">
        {place.milesAway === 0 ? 'Your area' : `${place.milesAway} mi away`} · {postCount(place.posts.length)}
      </p>
      <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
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
                <span className="line-clamp-2 block text-sm text-ink">{post.snippet || 'Shared a picture'}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Map of open posts near my city (backend/routes/nearby.js), one pin per city.
// Leaflet owns the map element; React only renders what's inside the open pop-up.
export default function NearbyMap({ onOpenPost, onEditProfile, onUnauthorized }) {
  const [data, setData] = useState(null); // null until loaded
  const [error, setError] = useState('');
  const [noLocation, setNoLocation] = useState('');
  const [selected, setSelected] = useState(null); // the place whose pop-up is open
  const mapEl = useRef(null);
  const map = useRef(null);
  const popup = useRef(null);
  const [popupEl] = useState(() => document.createElement('div'));

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/nearby', { headers: authHeaders() })
      .then((res) => {
        if (!cancelled) setData(res.data);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        if (err.response?.data?.code === 'NO_LOCATION') setNoLocation(err.response.data.message);
        else setError('Could not load posts near you. Refresh to try again.');
      });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized]);

  // Opens a city's pop-up, from its pin or from its button under the map
  const openPlace = useCallback((place) => {
    if (!map.current) return;
    setSelected(place);
    popup.current.setLatLng([place.lat, place.lng]).openOn(map.current);
  }, []);

  useEffect(() => {
    if (!data || !mapEl.current) return;
    // One finger on a phone scrolls the page; pinch zooms the map
    const leaflet = L.map(mapEl.current, { scrollWheelZoom: false, dragging: !L.Browser.mobile });
    map.current = leaflet;
    L.tileLayer(TILE_URL, { maxZoom: 18, attribution: ATTRIBUTION }).addTo(leaflet);

    const primary = themeColor('--primary');
    const center = [data.center.lat, data.center.lng];
    const radius = data.radiusMiles * METERS_PER_MILE;
    // The circle's edges come from the centre, not the circle: Leaflet can't measure a layer
    // before the map has a view
    leaflet.fitBounds(L.latLng(center).toBounds(radius * 2));
    L.circle(center, { radius, color: primary, weight: 1.5, fillColor: primary, fillOpacity: 0.06, interactive: false }).addTo(leaflet);
    L.circleMarker(center, { radius: 5, color: primary, fillColor: primary, fillOpacity: 1, interactive: false }).addTo(leaflet);

    popup.current = L.popup({ maxWidth: 280, minWidth: 240, offset: [0, -14], autoPanPadding: [16, 16] }).setContent(
      popupEl
    );
    data.places.forEach((place) => {
      L.marker([place.lat, place.lng], {
        icon: L.divIcon({ className: 'nearby-pin', html: String(place.posts.length), iconSize: [32, 32] }),
        title: `${place.city || 'Unknown city'}: ${postCount(place.posts.length)}`,
        alt: `${place.city || 'Unknown city'}: ${postCount(place.posts.length)}`,
      })
        .on('click', () => openPlace(place))
        .addTo(leaflet);
    });
    leaflet.on('popupclose', () => setSelected(null));

    return () => {
      leaflet.remove();
      map.current = null;
    };
  }, [data, popupEl, openPlace]);

  // Leaflet measured the pop-up before React filled it in: measure again
  useEffect(() => {
    if (selected) popup.current?.update();
  }, [selected]);

  if (noLocation) {
    return (
      <div className="mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm ring-1 ring-line">
        <p className="font-medium text-ink">{noLocation}</p>
        <button
          type="button"
          onClick={onEditProfile}
          className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover"
        >
          Add your city
        </button>
      </div>
    );
  }
  if (error) return <p className="mt-4 text-sm text-danger">{error}</p>;
  if (!data) return <p className="mt-4 text-base text-muted">Loading the map…</p>;

  const total = data.places.reduce((sum, p) => sum + p.posts.length, 0);
  return (
    <>
      <p className="mt-1 text-muted">
        {total === 0
          ? `No open posts within ${data.radiusMiles} miles of ${data.center.city || 'your city'} yet.`
          : `${postCount(total)} in ${data.places.length} ${data.places.length === 1 ? 'city' : 'cities'} within ${data.radiusMiles} miles of ${data.center.city || 'your city'}. Tap a pin or a city below to see them.`}
      </p>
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
                {place.city || 'Unknown city'} · {place.posts.length}
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && createPortal(<PlacePosts place={selected} onOpenPost={onOpenPost} />, popupEl)}
    </>
  );
}
