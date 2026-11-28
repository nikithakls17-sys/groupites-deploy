import { useEffect, useMemo, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import axios from 'axios';
import { getCities, getCountries, getStates } from '../utils/places';
import { locateMe } from '../utils/geolocation';
import { resizeImage } from '../utils/images';
import { getCurrentUserId } from '../utils/auth';
import Avatar from '../components/Avatar';
import StickFigure from '../components/StickFigure';
import Certifications from '../components/Certifications';
import TagChips from '../components/TagChips';
import VerifiedBadge from '../components/VerifiedBadge';
import { MapPin, Pencil } from 'lucide-react';
import { ICON } from '../components/icons';

const ADD_NEW = '__add_new__';
const customCode = (name) => `CUSTOM:${name.toUpperCase().replace(/\s+/g, '-')}`;
const isCustom = (code) => code.startsWith('CUSTOM:');

// Place lists from the backend; typed-in places (custom codes) have none
const statesOf = (cCode) => (cCode && !isCustom(cCode) ? getStates(cCode) : Promise.resolve([]));
const citiesOf = (cCode, sCode) =>
  cCode && sCode && !isCustom(cCode) && !isCustom(sCode) ? getCities(cCode, sCode) : Promise.resolve([]);
const PLACES_ERROR = 'Could not load the list of places. You can still type your own.';

const DEFAULT_VALUES = {
  name: '',
  country: '',
  state: '',
  city: '',
  university: '',
  bio: '',
  avatar: '',
};

// Keep only the form fields from an API response (drops id, email, etc.)
const toFormValues = (profile = {}) =>
  Object.fromEntries(
    Object.entries(DEFAULT_VALUES).map(([key, fallback]) => [key, profile[key] ?? fallback])
  );

// Token is stored by App.jsx on login/signup
const authHeaders = () => ({
  Authorization: `Bearer ${window.localStorage.getItem('groupites-token')}`,
});

function LocationCombo({ label, value, options, onSelect, onAddOption, disabled, error }) {
  const [isAdding, setIsAdding] = useState(false);
  const [draft, setDraft] = useState('');

  const commitAdd = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    const opt = { name: trimmed, code: customCode(trimmed) };
    onAddOption(opt);
    onSelect(opt);
    setDraft('');
    setIsAdding(false);
  };

  const selectedCode = options.find((o) => o.name === value)?.code || '';

  return (
    <div>
      <label className="block text-sm font-medium text-ink">
        {label}
      </label>
      {isAdding ? (
        <div className="mt-1 flex gap-2">
          <input
            autoFocus
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitAdd();
              }
              if (e.key === 'Escape') {
                setIsAdding(false);
                setDraft('');
              }
            }}
            placeholder={`New ${label.toLowerCase()}`}
            className="block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <button
            type="button"
            onClick={commitAdd}
            className="shrink-0 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover"
          >
            Add
          </button>
          <button
            type="button"
            onClick={() => {
              setIsAdding(false);
              setDraft('');
            }}
            className="shrink-0 rounded-lg border border-line px-3 py-2 text-sm font-medium text-ink hover:bg-soft"
          >
            Cancel
          </button>
        </div>
      ) : (
        <select
          value={selectedCode}
          disabled={disabled}
          onChange={(e) => {
            if (e.target.value === ADD_NEW) {
              setIsAdding(true);
              return;
            }
            const opt = options.find((o) => o.code === e.target.value);
            if (opt) onSelect(opt);
          }}
          className="mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-page disabled:text-muted"
        >
          <option value="" disabled>
            {disabled ? `Choose ${label.toLowerCase()} above first` : `Select ${label.toLowerCase()}`}
          </option>
          {options.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.name}
            </option>
          ))}
          <option value={ADD_NEW}>+ Add new {label.toLowerCase()}...</option>
        </select>
      )}
      {error && <p className="mt-1 text-sm text-danger">{error.message}</p>}
    </div>
  );
}

// Profile picture: shrunk to 256px in the browser and saved with the profile
function AvatarPicker({ value, name, onChange }) {
  const [error, setError] = useState('');

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // picking the same file again should still fire onChange
    if (!file) return;
    setError('');
    try {
      onChange(await resizeImage(file, 256, 0.85));
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <span className="block text-sm font-medium text-ink">Profile picture</span>
      <div className="mt-2 flex items-center gap-4">
        <Avatar src={value} name={name} className="h-16 w-16 text-2xl" />
        <label className="cursor-pointer rounded-lg border border-line px-3 py-2 text-sm font-medium tracking-button text-ink hover:bg-soft">
          {value ? 'Change picture' : 'Upload picture'}
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFile} className="sr-only" />
        </label>
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-sm font-medium text-link hover:text-link-hover"
          >
            Remove
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-sm text-danger">{error}</p>}
    </div>
  );
}

export default function ProfilePage({ setupMode = false, onEditInterests, onSaved, onUnauthorized }) {
  const [loadState, setLoadState] = useState('loading'); // loading | ready | error
  const [interests, setInterests] = useState([]); // skills & interests, edited on the Interests page
  const [verification, setVerification] = useState(null); // { verified, canVerify, university }
  const [figure, setFigure] = useState(null); // my stick figure (edited in Settings > My character)
  const isVerified = Boolean(verification?.verified);
  const [savedProfile, setSavedProfile] = useState(DEFAULT_VALUES);
  const [saveState, setSaveState] = useState('idle'); // idle | saving | success | error
  const [saveError, setSaveError] = useState('');
  const [countryCode, setCountryCode] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [customCountries, setCustomCountries] = useState([]);
  const [customStates, setCustomStates] = useState({}); // { [countryCode]: opt[] }
  const [customCities, setCustomCities] = useState({}); // { "countryCode|stateCode": opt[] }
  // Place lists fetched as the dropdowns need them (see utils/places.js)
  const [countries, setCountries] = useState([]); // [{ name, code }]
  const [statesByCountry, setStatesByCountry] = useState({}); // { [countryCode]: [{ name, code, lat, lng }] }
  const [citiesByState, setCitiesByState] = useState({}); // { "countryCode|stateCode": [{ name, lat, lng }] }
  const [placesError, setPlacesError] = useState('');
  const [universities, setUniversities] = useState([]); // suggestions from other members
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState('');

  const {
    register,
    control,
    handleSubmit,
    setValue,
    reset,
    watch,
    formState: { errors },
  } = useForm({
    defaultValues: DEFAULT_VALUES,
  });

  // Fill the form with a saved profile. The dropdowns are keyed by ISO code,
  // so look the codes back up from the stored names (or re-add them as
  // custom options if the user typed their own).
  const applyProfile = async (profile) => {
    const values = toFormValues(profile);
    reset(values);
    setSavedProfile(values);

    let cCode = '';
    let sCode = '';
    if (values.country) {
      const match = (await getCountries()).find((c) => c.name === values.country);
      cCode = match ? match.code : customCode(values.country);
      if (!match) {
        setCustomCountries((prev) =>
          prev.some((o) => o.code === cCode) ? prev : [...prev, { name: values.country, code: cCode }]
        );
      }
    }
    if (cCode && values.state) {
      const match = (await statesOf(cCode)).find((s) => s.name === values.state);
      sCode = match ? match.code : customCode(values.state);
      if (!match) {
        setCustomStates((prev) =>
          (prev[cCode] || []).some((o) => o.code === sCode)
            ? prev
            : { ...prev, [cCode]: [...(prev[cCode] || []), { name: values.state, code: sCode }] }
        );
      }
    }
    if (sCode && values.city) {
      const known = (await citiesOf(cCode, sCode)).some((c) => c.name === values.city);
      if (!known) {
        const key = `${cCode}|${sCode}`;
        setCustomCities((prev) =>
          (prev[key] || []).some((o) => o.code === values.city)
            ? prev
            : { ...prev, [key]: [...(prev[key] || []), { name: values.city, code: values.city }] }
        );
      }
    }
    setCountryCode(cCode);
    setStateCode(sCode);
  };

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/users/me', { headers: authHeaders() })
      .then(async (res) => {
        if (cancelled) return;
        // If the place lists can't load, the form still opens with the saved names
        await applyProfile(res.data).catch(() => setPlacesError(PLACES_ERROR));
        if (cancelled) return;
        setInterests(res.data.interests || []);
        setVerification(res.data.verification || null);
        setFigure(res.data.figure || null);
        setLoadState('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) {
          onUnauthorized?.();
          return;
        }
        console.error('Failed to load profile', err);
        setLoadState('error');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Universities other members entered, offered as suggestions so spellings match
  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/users/universities', { headers: authHeaders() })
      .then((res) => !cancelled && setUniversities(res.data))
      .catch(() => {}); // only suggestions: typing still works without them
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch each list when its dropdown needs it
  useEffect(() => {
    let cancelled = false;
    getCountries()
      .then((list) => !cancelled && setCountries(list))
      .catch(() => !cancelled && setPlacesError(PLACES_ERROR));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!countryCode || isCustom(countryCode)) return;
    let cancelled = false;
    getStates(countryCode)
      .then((list) => !cancelled && setStatesByCountry((prev) => ({ ...prev, [countryCode]: list })))
      .catch(() => !cancelled && setPlacesError(PLACES_ERROR));
    return () => {
      cancelled = true;
    };
  }, [countryCode]);

  useEffect(() => {
    if (!countryCode || !stateCode || isCustom(countryCode) || isCustom(stateCode)) return;
    let cancelled = false;
    const key = `${countryCode}|${stateCode}`;
    getCities(countryCode, stateCode)
      .then((list) => !cancelled && setCitiesByState((prev) => ({ ...prev, [key]: list })))
      .catch(() => !cancelled && setPlacesError(PLACES_ERROR));
    return () => {
      cancelled = true;
    };
  }, [countryCode, stateCode]);

  const countryOptions = useMemo(
    () => [...countries, ...customCountries].sort((a, b) => a.name.localeCompare(b.name)),
    [countries, customCountries]
  );

  const stateOptions = useMemo(() => {
    if (!countryCode) return [];
    const base = (statesByCountry[countryCode] || []).map((s) => ({ name: s.name, code: s.code }));
    return [...base, ...(customStates[countryCode] || [])].sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }, [countryCode, statesByCountry, customStates]);

  const cityOptions = useMemo(() => {
    if (!countryCode || !stateCode) return [];
    const key = `${countryCode}|${stateCode}`;
    const base = (citiesByState[key] || []).map((c) => ({ name: c.name, code: c.name }));
    return [...base, ...(customCities[key] || [])].sort((a, b) => a.name.localeCompare(b.name));
  }, [countryCode, stateCode, citiesByState, customCities]);

  const handleUseMyLocation = async () => {
    setLocating(true);
    setLocateError('');
    try {
      const detected = await locateMe();
      if (!detected.country) {
        throw new Error('Could not determine your location from those coordinates.');
      }

      const countryMatch =
        countryOptions.find((o) => o.name.toLowerCase() === detected.country.toLowerCase()) || {
          name: detected.country,
          code: customCode(detected.country),
        };
      if (!countryOptions.some((o) => o.code === countryMatch.code)) {
        setCustomCountries((prev) => [...prev, countryMatch]);
      }
      setValue('country', countryMatch.name, { shouldValidate: true });
      setValue('state', '');
      setValue('city', '');
      setCountryCode(countryMatch.code);
      setStateCode('');

      if (detected.state) {
        const availableStates = (await statesOf(countryMatch.code)).map((s) => ({ name: s.name, code: s.code }));
        const stateMatch =
          availableStates.find((o) => o.name.toLowerCase() === detected.state.toLowerCase()) || {
            name: detected.state,
            code: customCode(detected.state),
          };
        if (!availableStates.some((o) => o.code === stateMatch.code)) {
          setCustomStates((prev) => ({
            ...prev,
            [countryMatch.code]: [...(prev[countryMatch.code] || []), stateMatch],
          }));
        }
        setValue('state', stateMatch.name, { shouldValidate: true });
        setStateCode(stateMatch.code);

        if (detected.city) {
          const availableCities = (await citiesOf(countryMatch.code, stateMatch.code)).map((c) => ({
            name: c.name,
            code: c.name,
          }));
          const cityMatch =
            availableCities.find((o) => o.name.toLowerCase() === detected.city.toLowerCase()) || {
              name: detected.city,
              code: detected.city,
            };
          if (!availableCities.some((o) => o.code === cityMatch.code)) {
            const key = `${countryMatch.code}|${stateMatch.code}`;
            setCustomCities((prev) => ({
              ...prev,
              [key]: [...(prev[key] || []), cityMatch],
            }));
          }
          setValue('city', cityMatch.name, { shouldValidate: true });
        }
      }
    } catch (err) {
      console.error('Failed to detect location', err);
      setLocateError(
        err && err.code === 1
          ? 'Location permission was denied — you can still pick your location manually.'
          : 'Could not detect your location automatically. Please select it manually.'
      );
    } finally {
      setLocating(false);
    }
  };

  // Map coordinates for the chosen city (or its state if the city isn't in
  // the dataset). Saved with the profile so feeds can filter by distance.
  const coordsFor = async (city) => {
    const place =
      (await citiesOf(countryCode, stateCode)).find((c) => c.name === city) ||
      (await statesOf(countryCode)).find((s) => s.code === stateCode);
    return typeof place?.lat === 'number' ? { lat: place.lat, lng: place.lng } : { lat: null, lng: null };
  };

  const onSave = async (data) => {
    setSaveState('saving');
    setSaveError('');
    try {
      const payload = { ...toFormValues(data), ...(await coordsFor(data.city).catch(() => ({ lat: null, lng: null }))) };
      const res = await axios.put('/api/users/me', payload, { headers: authHeaders() });
      await applyProfile(res.data).catch(() => setPlacesError(PLACES_ERROR)); // the saved version becomes what Cancel goes back to
      setSaveState('success');
      onSaved?.(res.data); // tells App which setup steps are done now
    } catch (err) {
      if (err.response?.status === 401) {
        onUnauthorized?.();
        return;
      }
      console.error('Failed to save profile', err);
      setSaveError(err.response?.data?.message || '');
      setSaveState('error');
    }
  };

  const onCancel = () => {
    applyProfile(savedProfile).catch(() => setPlacesError(PLACES_ERROR));
    setSaveState('idle');
  };

  if (loadState === 'loading') {
    return <div className="p-8 text-base text-muted">Loading profile…</div>;
  }
  if (loadState === 'error') {
    return (
      <div className="p-8 text-sm text-danger">
        Could not load your profile. Make sure the backend is running, then refresh.
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-page py-8 px-4 transition-colors sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl">
        <div className="overflow-hidden rounded-2xl bg-surface shadow-sm ring-1 ring-line">
          {/* Header */}
          <div className="bg-primary px-6 py-8 sm:px-10">
            <div className="flex items-center gap-4">
              <div className="rounded-full ring-4 ring-on-primary/30">
                <Avatar src={watch('avatar')} name={watch('name')} />
              </div>
              {figure && (
                <div className="flex h-20 w-20 items-end justify-center rounded-full bg-surface ring-4 ring-on-primary/30">
                  <StickFigure figure={figure} size={72} title="My character" />
                </div>
              )}
              <div className="text-on-primary">
                <h1>My Profile</h1>
                {isVerified && <VerifiedBadge verified className="mt-1" />}
                <p className="text-on-primary/80">
                  Your picture, name, location, bio and skills &amp; interests.
                </p>
              </div>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit(onSave)} className="space-y-6 px-6 py-8 sm:px-10">
            {saveState === 'success' && (
              <div
                role="status"
                className="rounded-lg border border-accent bg-accent/20 px-4 py-3 text-base text-ink"
              >
                Profile saved successfully!
              </div>
            )}
            {saveState === 'error' && (
              <div
                role="alert"
                className="rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
              >
                {saveError || 'Something went wrong saving your profile. Please try again.'}
              </div>
            )}

            {/* Picture */}
            <Controller
              name="avatar"
              control={control}
              render={({ field }) => (
                <AvatarPicker value={field.value} name={watch('name')} onChange={field.onChange} />
              )}
            />

            {/* Name */}
            <div>
              <label htmlFor="name" className="block text-sm font-medium text-ink">
                Name
              </label>
              <input
                id="name"
                type="text"
                className="mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                placeholder="e.g. Jamie Rivera"
                {...register('name', {
                  required: 'Name is required',
                  minLength: { value: 3, message: 'Name must be at least 3 characters' },
                })}
              />
              {errors.name && (
                <p className="mt-1 text-sm text-danger">{errors.name.message}</p>
              )}
            </div>

            {/* Location: country / state / city */}
            <div>
              <div className="flex items-center justify-between">
                <span className="block text-sm font-medium text-ink">
                  Location
                </span>
                <button
                  type="button"
                  onClick={handleUseMyLocation}
                  disabled={locating}
                  className="flex min-h-9 items-center gap-1.5 text-sm font-medium text-link hover:text-link-hover disabled:opacity-50"
                >
                  <MapPin {...ICON} size={18} />
                  {locating ? 'Locating…' : 'Use my current location'}
                </button>
              </div>
              {locateError && (
                <p className="mt-1 text-base text-ink">{locateError}</p>
              )}
              {placesError && <p className="mt-1 text-sm text-danger">{placesError}</p>}

              <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Controller
                  name="country"
                  control={control}
                  rules={{ required: 'Country is required' }}
                  render={({ field, fieldState }) => (
                    <LocationCombo
                      label="Country"
                      value={field.value}
                      options={countryOptions}
                      onSelect={(opt) => {
                        field.onChange(opt.name);
                        setCountryCode(opt.code);
                        setStateCode('');
                        setValue('state', '');
                        setValue('city', '');
                      }}
                      onAddOption={(opt) => setCustomCountries((prev) => [...prev, opt])}
                      error={fieldState.error}
                    />
                  )}
                />
                <Controller
                  name="state"
                  control={control}
                  rules={{ required: 'State is required' }}
                  render={({ field, fieldState }) => (
                    <LocationCombo
                      label="State"
                      value={field.value}
                      options={stateOptions}
                      onSelect={(opt) => {
                        field.onChange(opt.name);
                        setStateCode(opt.code);
                        setValue('city', '');
                      }}
                      onAddOption={(opt) =>
                        setCustomStates((prev) => ({
                          ...prev,
                          [countryCode]: [...(prev[countryCode] || []), opt],
                        }))
                      }
                      disabled={!countryCode}
                      error={fieldState.error}
                    />
                  )}
                />
                <Controller
                  name="city"
                  control={control}
                  rules={{ required: 'City is required' }}
                  render={({ field, fieldState }) => (
                    <LocationCombo
                      label="City"
                      value={field.value}
                      options={cityOptions}
                      onSelect={(opt) => field.onChange(opt.name)}
                      onAddOption={(opt) => {
                        const key = `${countryCode}|${stateCode}`;
                        setCustomCities((prev) => ({
                          ...prev,
                          [key]: [...(prev[key] || []), opt],
                        }));
                      }}
                      disabled={!stateCode}
                      error={fieldState.error}
                    />
                  )}
                />
              </div>
              <p className="mt-2 text-xs text-muted">
                Everyone picks from the same country/state/city list (sourced from a full
                world database) so locations stay consistent for matching. Use "+ Add new"
                only if yours truly isn't listed.
              </p>
            </div>

            {/* University */}
            <div>
              <label htmlFor="university" className="block text-sm font-medium text-ink">
                University <span className="font-normal text-muted">(optional)</span>
              </label>
              <input
                id="university"
                type="text"
                list="university-options"
                maxLength={120}
                autoComplete="off"
                className="mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                placeholder="e.g. University of Central Missouri"
                readOnly={isVerified}
                aria-describedby="university-help"
                {...register('university')}
              />
              <datalist id="university-options">
                {universities.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
              <p id="university-help" className="mt-1 text-xs text-muted">
                {isVerified
                  ? 'Set from your verified university email, so it can’t be changed.'
                  : verification?.canVerify
                    ? `Verify your student email in Settings to confirm ${verification.university} and get the Verified student badge.`
                    : 'Lets Find show you what’s happening at your university.'}
              </p>
            </div>

            {/* Bio */}
            <div>
              <label htmlFor="bio" className="block text-sm font-medium text-ink">
                Bio
              </label>
              <textarea
                id="bio"
                rows={4}
                className="mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                placeholder="Tell other members a little about yourself..."
                {...register('bio', { required: 'Please tell us a bit about yourself' })}
              />
              {errors.bio && <p className="mt-1 text-sm text-danger">{errors.bio.message}</p>}
            </div>

            {/* Skills & interests: read-only here, edited on the Interests page */}
            <div>
              <div className="flex items-center justify-between">
                <span className="block text-sm font-medium text-ink">Skills &amp; Interests</span>
                <button
                  type="button"
                  onClick={onEditInterests}
                  className="flex items-center gap-1.5 text-sm font-medium text-link hover:text-link-hover"
                >
                  <Pencil {...ICON} size={16} />
                  Edit
                </button>
              </div>
              <div className="mt-2">
                {interests.length > 0 ? (
                  <TagChips tags={interests} />
                ) : (
                  <p className="text-sm text-muted">None yet. Add some so people with the same skills can find you.</p>
                )}
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onCancel}
                disabled={saveState === 'saving'}
                className="inline-flex justify-center rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink shadow-sm hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saveState === 'saving'}
                className="inline-flex justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary shadow-sm hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saveState === 'saving' ? 'Saving...' : setupMode ? 'Save and continue' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>

        <Certifications
          userId={getCurrentUserId()}
          editable
          skills={interests}
          onEditSkills={onEditInterests}
          onUnauthorized={onUnauthorized}
          className="mt-6 rounded-2xl bg-surface px-6 py-8 shadow-sm ring-1 ring-line sm:px-10"
        />
      </div>
    </div>
  );
}
