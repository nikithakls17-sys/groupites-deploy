import axios from 'axios';

// Country / state / city lists for the Profile location picker, fetched from the backend
// one list at a time (the full dataset is megabytes) and remembered for this visit.
const cache = new Map();

function getList(url) {
  if (!cache.has(url)) {
    const request = axios.get(url).then((res) => res.data);
    request.catch(() => cache.delete(url)); // let a failed list be retried
    cache.set(url, request);
  }
  return cache.get(url);
}

// [{ name, code }]
export const getCountries = () => getList('/api/places/countries');

// [{ name, code, lat, lng }]
export const getStates = (countryCode) =>
  getList(`/api/places/countries/${encodeURIComponent(countryCode)}/states`);

// [{ name, lat, lng }]
export const getCities = (countryCode, stateCode) =>
  getList(
    `/api/places/countries/${encodeURIComponent(countryCode)}/states/${encodeURIComponent(stateCode)}/cities`
  );
