import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './NearbyMap.css';

// Same free map pictures and credit line as NearbyMap.jsx
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const CITY_ZOOM = 10;

const themeColor = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// One pin on the post page, at the author's city centre (place: { lat, lng } from GET /api/posts/:id).
// Leaflet owns the map element.
export default function PostMap({ place, label }) {
  const mapEl = useRef(null);

  useEffect(() => {
    if (!mapEl.current) return;
    // One finger on a phone scrolls the page; pinch zooms the map
    const map = L.map(mapEl.current, { scrollWheelZoom: false, dragging: !L.Browser.mobile });
    L.tileLayer(TILE_URL, { maxZoom: 18, attribution: ATTRIBUTION }).addTo(map);
    map.setView([place.lat, place.lng], CITY_ZOOM);

    const primary = themeColor('--primary');
    L.circleMarker([place.lat, place.lng], {
      radius: 9,
      color: themeColor('--surface'),
      weight: 3,
      fillColor: primary,
      fillOpacity: 1,
    })
      .bindTooltip(label, { permanent: true, direction: 'top', offset: [0, -10] })
      .addTo(map);

    return () => map.remove();
  }, [place.lat, place.lng, label]);

  return (
    // isolate keeps Leaflet's layers under the phone top bar and menu
    <div className="isolate overflow-hidden rounded-2xl ring-1 ring-line">
      <div ref={mapEl} className="nearby-map h-56 sm:h-64" role="region" aria-label={`Map showing ${label}`} />
    </div>
  );
}
