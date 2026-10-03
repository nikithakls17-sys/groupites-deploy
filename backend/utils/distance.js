// Distance helpers for the "My city / within N miles" feed filters

const EARTH_RADIUS_MILES = 3958.8;
const toRad = (deg) => (deg * Math.PI) / 180;

const hasCoords = (u) => typeof u?.lat === 'number' && typeof u?.lng === 'number';

// Great-circle (haversine) distance between two {lat, lng} points
function milesBetween(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(h));
}

const sameText = (x = '', y = '') => x.trim().toLowerCase() === y.trim().toLowerCase();

function sameCity(a, b) {
  return Boolean(a.city) && sameText(a.city, b.city) && sameText(a.state, b.state) && sameText(a.country, b.country);
}

// ?distance= "any" (default) | "city" | a number of miles
function parseDistance(value) {
  if (!value || value === 'any') return { kind: 'any' };
  if (value === 'city') return { kind: 'city' };
  const miles = Number(value);
  return Number.isFinite(miles) && miles > 0 ? { kind: 'miles', miles } : { kind: 'any' };
}

// Can `viewer` use this filter at all? (needs a city, or coordinates for miles)
function canFilter(viewer, filter) {
  if (filter.kind === 'city') return Boolean(viewer?.city);
  if (filter.kind === 'miles') return hasCoords(viewer);
  return true;
}

function withinDistance(viewer, other, filter) {
  if (filter.kind === 'any') return true;
  if (!other) return false;
  if (filter.kind === 'city') return sameCity(viewer, other);
  return hasCoords(other) && milesBetween(viewer, other) <= filter.miles;
}

module.exports = { milesBetween, hasCoords, parseDistance, canFilter, withinDistance };
