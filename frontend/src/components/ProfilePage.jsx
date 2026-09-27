import { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import axios from 'axios';

// Starter taxonomy so every user picks from the same canonical
// country -> state -> city values. "Add new" appends to this pool
// (locally, for now) so the new value becomes selectable by name.
const DEFAULT_LOCATIONS = {
  'United States': {
    Missouri: ['Warrensburg', 'Kansas City', 'St. Louis', 'Columbia'],
    California: ['Los Angeles', 'San Francisco', 'San Diego'],
    'New York': ['New York City', 'Buffalo', 'Albany'],
  },
  Canada: {
    Ontario: ['Toronto', 'Ottawa'],
    'British Columbia': ['Vancouver', 'Victoria'],
  },
  India: {
    Maharashtra: ['Mumbai', 'Pune'],
    Karnataka: ['Bangalore', 'Mysore'],
  },
};

const SKILL_SUGGESTIONS = ['Sports', 'Frontend', 'Backend', 'Ceramics', 'Piano'];
const INTEREST_SUGGESTIONS = ['Movies', 'Dance', 'Baking', 'Reading', 'Gaming', 'Travel'];
const MIN_SKILLS = 3;
const ADD_NEW = '__add_new__';

const DEFAULT_VALUES = {
  username: '',
  country: '',
  state: '',
  city: '',
  skills: [],
  interests: [],
  bio: '',
};

function LocationCombo({ label, value, onChange, options, onAddOption, disabled, error }) {
  const [isAdding, setIsAdding] = useState(false);
  const [draft, setDraft] = useState('');

  const commitAdd = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onAddOption(trimmed);
    onChange(trimmed);
    setDraft('');
    setIsAdding(false);
  };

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
          value={value || ''}
          disabled={disabled}
          onChange={(e) => {
            if (e.target.value === ADD_NEW) {
              setIsAdding(true);
              return;
            }
            onChange(e.target.value);
          }}
          className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:bg-gray-100 disabled:text-gray-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:disabled:bg-gray-900 dark:disabled:text-gray-600"
        >
          <option value="" disabled>
            {disabled ? `Choose ${label.toLowerCase()} above first` : `Select ${label.toLowerCase()}`}
          </option>
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
          <option value={ADD_NEW}>+ Add new {label.toLowerCase()}...</option>
        </select>
      )}
      {error && <p className="mt-1 text-sm text-red-600">{error.message}</p>}
    </div>
  );
}

function ChipMultiSelect({ label, value = [], onChange, suggestions, error, hint }) {
  const [draft, setDraft] = useState('');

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
    (v) => !suggestions.some((s) => s.toLowerCase() === v.toLowerCase())
  );

  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
        {label}
      </label>
      {hint && <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">{hint}</p>}

      <div className="mt-2 flex flex-wrap gap-2">
        {suggestions.map((s) => {
          const selected = value.includes(s);
          return (
            <button
              type="button"
              key={s}
              onClick={() => toggle(s)}
              className={
                selected
                  ? 'rounded-full bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white'
                  : 'rounded-full border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700'
              }
            >
              {selected ? `${s} ✓` : s}
            </button>
          );
        })}
      </div>

      {customChips.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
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

export default function ProfilePage({ initialProfile }) {
  const [saveState, setSaveState] = useState('idle'); // idle | saving | success | error
  const [locations, setLocations] = useState(DEFAULT_LOCATIONS);

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm({
    defaultValues: { ...DEFAULT_VALUES, ...initialProfile },
  });

  const country = watch('country');
  const state = watch('state');

  const stateOptions = country ? Object.keys(locations[country] || {}) : [];
  const cityOptions = country && state ? locations[country]?.[state] || [] : [];

  const addCountry = (name) => {
    setLocations((prev) => (prev[name] ? prev : { ...prev, [name]: {} }));
  };

  const addState = (name) => {
    setLocations((prev) => ({
      ...prev,
      [country]: { ...prev[country], [name]: prev[country]?.[name] || [] },
    }));
  };

  const addCity = (name) => {
    setLocations((prev) => ({
      ...prev,
      [country]: {
        ...prev[country],
        [state]: [...(prev[country]?.[state] || []), name],
      },
    }));
  };

  const onSave = async (data) => {
    setSaveState('saving');
    try {
      await axios.post('/api/user/profile', {
        username: data.username,
        country: data.country,
        state: data.state,
        city: data.city,
        skills: data.skills,
        interests: data.interests,
        bio: data.bio,
      });
      setSaveState('success');
    } catch (err) {
      console.error('Failed to save profile', err);
      setSaveState('error');
    }
  };

  const onCancel = () => {
    reset({ ...DEFAULT_VALUES, ...initialProfile });
    setSaveState('idle');
  };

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
                Something went wrong saving your profile. Please try again.
              </div>
            )}

            {/* Username */}
            <div>
              <label htmlFor="username" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                Username
              </label>
              <input
                id="username"
                type="text"
                className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                placeholder="e.g. jrivera22"
                {...register('username', {
                  required: 'Username is required',
                  minLength: { value: 3, message: 'Username must be at least 3 characters' },
                })}
              />
              {errors.username && (
                <p className="mt-1 text-sm text-red-600">{errors.username.message}</p>
              )}
            </div>

            {/* Location: country / state / city */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Controller
                name="country"
                control={control}
                rules={{ required: 'Country is required' }}
                render={({ field, fieldState }) => (
                  <LocationCombo
                    label="Country"
                    value={field.value}
                    onChange={(v) => {
                      field.onChange(v);
                      setValue('state', '');
                      setValue('city', '');
                    }}
                    options={Object.keys(locations)}
                    onAddOption={addCountry}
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
                    onChange={(v) => {
                      field.onChange(v);
                      setValue('city', '');
                    }}
                    options={stateOptions}
                    onAddOption={addState}
                    disabled={!country}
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
                    onChange={field.onChange}
                    options={cityOptions}
                    onAddOption={addCity}
                    disabled={!state}
                    error={fieldState.error}
                  />
                )}
              />
            </div>
            <p className="-mt-4 text-xs text-gray-400 dark:text-gray-500">
              For display purposes only — not used for real location services. Everyone
              picks from the same list so locations stay consistent; use "+ Add new" if
              yours isn't listed yet.
            </p>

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
                  suggestions={SKILL_SUGGESTIONS}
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
                  suggestions={INTEREST_SUGGESTIONS}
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
