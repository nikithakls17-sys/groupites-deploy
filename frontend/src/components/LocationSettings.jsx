import { useEffect, useState } from 'react';
import axios from 'axios';
import { authHeaders } from '../utils/auth';
import { getCities, getCountries, getStates } from '../utils/places';

const selectClass =
  'mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50';
const sameName = (a = '', b = '') => a.trim().toLowerCase() === b.trim().toLowerCase();

// Settings: set my location by hand (country, state, city). Cities from the list carry
// coordinates, which power "within N miles" filters, Surprise Me and nearest-first sorting.
export default function LocationSettings({ onUnauthorized }) {
  const [countries, setCountries] = useState([]);
  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  const [country, setCountry] = useState(''); // code
  const [state, setState] = useState(''); // code
  const [city, setCity] = useState(''); // name
  const [saved, setSaved] = useState(null); // { city, state, country } as saved
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { ok, message }

  // Current location + country list, then pre-select the saved place
  useEffect(() => {
    let ignore = false;
    Promise.all([axios.get('/api/users/me', { headers: authHeaders() }), getCountries()])
      .then(async ([me, countryList]) => {
        if (ignore) return;
        setCountries(countryList);
        const { city: c, state: s, country: n } = me.data;
        setSaved({ city: c, state: s, country: n });
        const ctry = countryList.find((x) => sameName(x.name, n));
        if (!ctry) return;
        setCountry(ctry.code);
        const stateList = await getStates(ctry.code);
        if (ignore) return;
        setStates(stateList);
        const st = stateList.find((x) => sameName(x.name, s));
        if (!st) return;
        setState(st.code);
        const cityList = await getCities(ctry.code, st.code);
        if (ignore) return;
        setCities(cityList);
        if (cityList.some((x) => sameName(x.name, c))) setCity(cityList.find((x) => sameName(x.name, c)).name);
      })
      .catch((err) => {
        if (ignore) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setResult({ ok: false, message: 'Could not load the place lists. Please refresh the page.' });
      })
      .finally(() => !ignore && setLoading(false));
    return () => {
      ignore = true;
    };
  }, [onUnauthorized]);

  const pickCountry = async (code) => {
    setCountry(code);
    setState('');
    setCity('');
    setStates([]);
    setCities([]);
    if (code) setStates(await getStates(code).catch(() => []));
  };
  const pickState = async (code) => {
    setState(code);
    setCity('');
    setCities([]);
    if (code) setCities(await getCities(country, code).catch(() => []));
  };

  const save = async (e) => {
    e.preventDefault();
    const ctry = countries.find((x) => x.code === country);
    const st = states.find((x) => x.code === state);
    const place = cities.find((x) => x.name === city);
    if (!ctry || !place || (states.length > 0 && !st)) {
      setResult({ ok: false, message: 'Pick your country, state and city.' });
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const body = { country: ctry.name, state: st?.name || '', city: place.name, lat: place.lat ?? null, lng: place.lng ?? null };
      const res = await axios.put('/api/users/me/location', body, { headers: authHeaders() });
      setSaved({ city: res.data.city, state: res.data.state, country: res.data.country });
      setResult({ ok: true, message: res.data.message });
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setResult({ ok: false, message: err.response?.data?.message || 'Could not save your location. Please try again.' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <p className="text-sm text-muted">Loading…</p>;

  return (
    <form onSubmit={save} className="space-y-4 rounded-2xl bg-surface p-5 ring-1 ring-line">
      <p className="text-sm text-muted">
        {saved?.city ? `Now: ${[saved.city, saved.state, saved.country].filter(Boolean).join(', ')}` : 'No location set yet.'}
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <div>
        <label htmlFor="loc-country" className="block text-sm font-medium text-ink">
          Country
        </label>
        <select id="loc-country" value={country} onChange={(e) => pickCountry(e.target.value)} className={selectClass}>
          <option value="">Choose a country</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="loc-state" className="block text-sm font-medium text-ink">
          State / province
        </label>
        <select id="loc-state" value={state} onChange={(e) => pickState(e.target.value)} disabled={!country} className={selectClass}>
          <option value="">Choose a state</option>
          {states.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="loc-city" className="block text-sm font-medium text-ink">
          City
        </label>
        <select id="loc-city" value={city} onChange={(e) => setCity(e.target.value)} disabled={!state} className={selectClass}>
          <option value="">Choose a city</option>
          {cities.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      </div>
      <button
        type="submit"
        disabled={busy}
        className="rounded-lg bg-primary px-4 py-2 font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
      >
        {busy ? 'Saving…' : 'Save location'}
      </button>
      {result && (
        <p role="status" className={`text-sm ${result.ok ? 'text-primary' : 'text-danger'}`}>
          {result.message}
        </p>
      )}
    </form>
  );
}
