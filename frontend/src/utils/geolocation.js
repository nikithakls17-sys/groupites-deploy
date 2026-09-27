// Browser geolocation + reverse geocoding, used by the "Use my
// location" buttons on the profile form and the Cards page.
//
// Reverse geocoding goes through OpenStreetMap's free Nominatim API
// (no key needed). Nominatim's usage policy caps this at ~1 request/
// second and asks that production apps run their own instance or use
// a paid provider (Google/Mapbox/etc.) instead — fine for this
// prototype, but swap it out before this goes to real users.
const REVERSE_GEOCODE_URL = 'https://nominatim.openstreetmap.org/reverse';

export function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Geolocation is not supported by this browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(position.coords),
      (err) => reject(err),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  });
}

export async function reverseGeocode({ latitude, longitude }) {
  const url = `${REVERSE_GEOCODE_URL}?format=jsonv2&lat=${latitude}&lon=${longitude}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error('Reverse geocoding request failed.');
  }
  const data = await res.json();
  const address = data.address || {};
  return {
    country: address.country || '',
    state: address.state || address.region || '',
    city: address.city || address.town || address.village || address.county || '',
  };
}

// Convenience wrapper: current position -> best-effort country/state/city names.
export async function locateMe() {
  const coords = await getCurrentPosition();
  return reverseGeocode(coords);
}
