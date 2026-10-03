import { useEffect, useMemo, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import axios from 'axios';
import { Country, State, City } from 'country-state-city';
import { locateMe } from '../utils/geolocation';
import { SKILL_CATEGORIES, INTEREST_CATEGORIES } from '../data/taxonomy';

const MIN_SKILLS = 3;
const ADD_NEW = '__add_new__';
const customCode = (name) => `CUSTOM:${name.toUpperCase().replace(/\s+/g, '-')}`;

const DEFAULT_VALUES = {
  name: '',
  country: '',
  state: '',
  city: '',
  skills: [],
  interests: [],
  bio: '',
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
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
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
            className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
          />
          <button
            type="button"
            onClick={commitAdd}
            className="shrink-0 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Add
          </button>
          <button
            type="button"
            onClick={() => {
              setIsAdding(false);
              setDraft('');
            }}
            className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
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
          className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:bg-gray-100 disabled:text-gray-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:disabled:bg-gray-900 dark:disabled:text-gray-600"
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
      {error && <p className="mt-1 text-sm text-red-600">{error.message}</p>}
    </div>
  );
}

function ChipMultiSelect({ label, value = [], onChange, categories, error, hint }) {
  const [draft, setDraft] = useState('');
  const allSuggestions = useMemo(() => Object.values(categories).flat(), [categories]);

  const toggle = (item) => {
    onChange(value.includes(item) ? value.filter((v) => v !== item) : [...value, item]);
  };

  const addCustom = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (!value.some((v) => v.toLowerCase() === trimmed.toLowerCase())) {
      onChange([...value, trimmed]);
    }
    setDraft('');
  };

  const customChips = value.filter(
    (v) => !allSuggestions.some((s) => s.toLowerCase() === v.toLowerCase())
  );

  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
        {label}
      </label>
      {hint && <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">{hint}</p>}

      <div className="mt-2 space-y-3">
        {Object.entries(categories).map(([category, items]) => (
          <div key={category}>
            <p className="text-xs font-semibold tracking-wide text-gray-400 uppercase dark:text-gray-500">
              {category}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {items.map((item) => {
                const selected = value.includes(item);
                return (
                  <button
                    type="button"
                    key={item}
                    onClick={() => toggle(item)}
                    className={
                      selected
                        ? 'rounded-full bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white'
                        : 'rounded-full border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700'
                    }
                  >
                    {selected ? `${item} ✓` : item}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {customChips.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {customChips.map((v) => (
            <span
              key={v}
              className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
            >
              {v}
              <button
                type="button"
                onClick={() => toggle(v)}
                aria-label={`Remove ${v}`}
                className="text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-100"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="mt-3 flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addCustom();
            }
          }}
          placeholder={`Add another ${label.toLowerCase().replace(/s$/, '')}...`}
          className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
        />
        <button
          type="button"
          onClick={addCustom}
          className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
        >
          Add
        </button>
      </div>

      {error && <p className="mt-1 text-sm text-red-600">{error.message}</p>}
    </div>
  );
}

export default function ProfilePage({ onUnauthorized }) {
  const [loadState, setLoadState] = useState('loading'); // loading | ready | error
  const [savedProfile, setSavedProfile] = useState(DEFAULT_VALUES);
  const [saveState, setSaveState] = useState('idle'); // idle | saving | success | error
  const [saveError, setSaveError] = useState('');
  const [countryCode, setCountryCode] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [customCountries, setCustomCountries] = useState([]);
  const [customStates, setCustomStates] = useState({}); // { [countryCode]: opt[] }
  const [customCities, setCustomCities] = useState({}); // { "countryCode|stateCode": opt[] }
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState('');

  const {
    register,
    control,
    handleSubmit,
    setValue,
    reset,
    formState: { errors },
  } = useForm({
    defaultValues: DEFAULT_VALUES,
  });

  // Fill the form with a saved profile. The dropdowns are keyed by ISO code,
  // so look the codes back up from the stored names (or re-add them as
  // custom options if the user typed their own).
  const applyProfile = (profile) => {
    const values = toFormValues(profile);
    reset(values);
    setSavedProfile(values);

    let cCode = '';
    let sCode = '';
    if (values.country) {
      const match = Country.getAllCountries().find((c) => c.name === values.country);
      cCode = match ? match.isoCode : customCode(values.country);
      if (!match) {
        setCustomCountries((prev) =>
          prev.some((o) => o.code === cCode) ? prev : [...prev, { name: values.country, code: cCode }]
        );
      }
    }
    if (cCode && values.state) {
      const match = cCode.startsWith('CUSTOM:')
        ? null
        : State.getStatesOfCountry(cCode).find((s) => s.name === values.state);
      sCode = match ? match.isoCode : customCode(values.state);
      if (!match) {
        setCustomStates((prev) =>
          (prev[cCode] || []).some((o) => o.code === sCode)
            ? prev
            : { ...prev, [cCode]: [...(prev[cCode] || []), { name: values.state, code: sCode }] }
        );
      }
    }
    if (sCode && values.city) {
      const known =
        !sCode.startsWith('CUSTOM:') &&
        City.getCitiesOfState(cCode, sCode).some((c) => c.name === values.city);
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
      .then((res) => {
        if (cancelled) return;
        applyProfile(res.data);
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

  const countryOptions = useMemo(() => {
    const base = Country.getAllCountries().map((c) => ({ name: c.name, code: c.isoCode }));
    return [...base, ...customCountries].sort((a, b) => a.name.localeCompare(b.name));
  }, [customCountries]);

  const stateOptions = useMemo(() => {
    if (!countryCode) return [];
    const base = countryCode.startsWith('CUSTOM:')
      ? []
      : State.getStatesOfCountry(countryCode).map((s) => ({ name: s.name, code: s.isoCode }));
    return [...base, ...(customStates[countryCode] || [])].sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }, [countryCode, customStates]);

  const cityOptions = useMemo(() => {
    if (!countryCode || !stateCode) return [];
    const base = stateCode.startsWith('CUSTOM:')
      ? []
      : City.getCitiesOfState(countryCode, stateCode).map((c) => ({ name: c.name, code: c.name }));
    const key = `${countryCode}|${stateCode}`;
    return [...base, ...(customCities[key] || [])].sort((a, b) => a.name.localeCompare(b.name));
  }, [countryCode, stateCode, customCities]);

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
        const availableStates = countryMatch.code.startsWith('CUSTOM:')
          ? []
          : State.getStatesOfCountry(countryMatch.code).map((s) => ({ name: s.name, code: s.isoCode }));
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
          const availableCities = stateMatch.code.startsWith('CUSTOM:')
            ? []
            : City.getCitiesOfState(countryMatch.code, stateMatch.code).map((c) => ({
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
  const coordsFor = (city) => {
    if (!countryCode || !stateCode || stateCode.startsWith('CUSTOM:')) return { lat: null, lng: null };
    const place =
      City.getCitiesOfState(countryCode, stateCode).find((c) => c.name === city) ||
      State.getStateByCodeAndCountry(stateCode, countryCode);
    return place?.latitude
      ? { lat: Number(place.latitude), lng: Number(place.longitude) }
      : { lat: null, lng: null };
  };

  const onSave = async (data) => {
    setSaveState('saving');
    setSaveError('');
    try {
      const payload = { ...toFormValues(data), ...coordsFor(data.city) };
      const res = await axios.put('/api/users/me', payload, { headers: authHeaders() });
      applyProfile(res.data); // the saved version becomes what Cancel goes back to
      setSaveState('success');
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
    applyProfile(savedProfile);
    setSaveState('idle');
  };

  if (loadState === 'loading') {
    return <div className="p-8 text-sm text-gray-500 dark:text-gray-400">Loading profile…</div>;
  }
  if (loadState === 'error') {
    return (
      <div className="p-8 text-sm text-red-600">
        Could not load your profile. Make sure the backend is running, then refresh.
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 transition-colors sm:px-6 lg:px-8 dark:bg-gray-950">
      <div className="mx-auto max-w-2xl">
        <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-200 dark:bg-gray-900 dark:ring-gray-800">
          {/* Header */}
          <div className="bg-gradient-to-r from-indigo-500 to-purple-500 px-6 py-8 sm:px-10">
            <div className="flex items-center gap-4">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-white/20 text-3xl font-semibold text-white ring-4 ring-white/30">
                {/* Avatar placeholder */}
                <span aria-hidden="true">🙂</span>
              </div>
              <div className="text-white">
                <h1 className="text-xl font-semibold sm:text-2xl">My Profile</h1>
                <p className="text-sm text-white/80">
                  Update your skills and interests so Groupites can match you better.
                </p>
              </div>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit(onSave)} className="space-y-6 px-6 py-8 sm:px-10">
            {saveState === 'success' && (
              <div
                role="status"
                className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 dark:border-green-900 dark:bg-green-900/30 dark:text-green-300"
              >
                Profile saved successfully!
              </div>
            )}
            {saveState === 'error' && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-900/30 dark:text-red-300"
              >
                {saveError || 'Something went wrong saving your profile. Please try again.'}
              </div>
            )}

            {/* Name */}
            <div>
              <label htmlFor="name" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                Name
              </label>
              <input
                id="name"
                type="text"
                className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                placeholder="e.g. Jamie Rivera"
                {...register('name', {
                  required: 'Name is required',
                  minLength: { value: 3, message: 'Name must be at least 3 characters' },
                })}
              />
              {errors.name && (
                <p className="mt-1 text-sm text-red-600">{errors.name.message}</p>
              )}
            </div>

            {/* Location: country / state / city */}
            <div>
              <div className="flex items-center justify-between">
                <span className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                  Location
                </span>
                <button
                  type="button"
                  onClick={handleUseMyLocation}
                  disabled={locating}
                  className="text-sm font-medium text-indigo-600 hover:text-indigo-800 disabled:opacity-50 dark:text-indigo-400 dark:hover:text-indigo-300"
                >
                  {locating ? 'Locating…' : '📍 Use my current location'}
                </button>
              </div>
              {locateError && (
                <p className="mt-1 text-sm text-amber-600 dark:text-amber-400">{locateError}</p>
              )}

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
              <p className="mt-2 text-xs text-gray-400 dark:text-gray-500">
                Everyone picks from the same country/state/city list (sourced from a full
                world database) so locations stay consistent for matching. Use "+ Add new"
                only if yours truly isn't listed.
              </p>
            </div>

            {/* Skills */}
            <Controller
              name="skills"
              control={control}
              rules={{
                validate: (v) =>
                  (v && v.length >= MIN_SKILLS) || `Select or add at least ${MIN_SKILLS} skills`,
              }}
              render={({ field, fieldState }) => (
                <ChipMultiSelect
                  label="Skills"
                  value={field.value}
                  onChange={field.onChange}
                  categories={SKILL_CATEGORIES}
                  error={fieldState.error}
                  hint={`Choose at least ${MIN_SKILLS} (${field.value?.length || 0}/${MIN_SKILLS} selected).`}
                />
              )}
            />

            {/* Interests */}
            <Controller
              name="interests"
              control={control}
              render={({ field }) => (
                <ChipMultiSelect
                  label="Interests"
                  value={field.value}
                  onChange={field.onChange}
                  categories={INTEREST_CATEGORIES}
                  hint="Optional — feel free to skip this section."
                />
              )}
            />

            {/* Bio */}
            <div>
              <label htmlFor="bio" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                Bio
              </label>
              <textarea
                id="bio"
                rows={4}
                className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                placeholder="Tell other members a little about yourself..."
                {...register('bio', { required: 'Please tell us a bit about yourself' })}
              />
              {errors.bio && <p className="mt-1 text-sm text-red-600">{errors.bio.message}</p>}
            </div>

            {/* Actions */}
            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onCancel}
                disabled={saveState === 'saving'}
                className="inline-flex justify-center rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saveState === 'saving'}
                className="inline-flex justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saveState === 'saving' ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
