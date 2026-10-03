// "How far away" picker shared by the Cards page and category feeds.
// Values match the backend's ?distance= parameter.
const DISTANCE_OPTIONS = [
  { value: 'any', label: 'Anywhere' },
  { value: 'city', label: 'My city' },
  { value: '10', label: '10 miles' },
  { value: '20', label: '20 miles' },
  { value: '50', label: '50 miles' },
];

export default function DistanceFilter({ value, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">📍 Distance from me:</span>
      {DISTANCE_OPTIONS.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          aria-pressed={value === opt.value}
          className={
            value === opt.value
              ? 'rounded-full bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white'
              : 'rounded-full bg-white px-3 py-1.5 text-sm font-medium text-gray-700 ring-1 ring-gray-300 hover:bg-gray-100 dark:bg-gray-900 dark:text-gray-300 dark:ring-gray-700 dark:hover:bg-gray-800'
          }
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

// Message shown when the backend says the user has no location to filter by
export function NoLocationNotice({ message }) {
  return (
    <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-900/30 dark:text-amber-300">
      {message || 'Add your city on your Profile to filter by distance.'}
    </p>
  );
}
