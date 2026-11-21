import { MapPin } from 'lucide-react';
import { ICON } from './icons';

// "How far away" picker shared by the Cards page, category feeds and Find (which passes its own options).
// Values match the backend's ?distance= parameter.
const DISTANCE_OPTIONS = [
  { value: 'any', label: 'Anywhere' },
  { value: 'city', label: 'My city' },
  { value: '10', label: '10 miles' },
  { value: '20', label: '20 miles' },
  { value: '50', label: '50 miles' },
];

export default function DistanceFilter({ value, onChange, options = DISTANCE_OPTIONS }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="flex items-center gap-1.5 text-sm font-medium text-ink">
        <MapPin {...ICON} />
        Distance from me:
      </span>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          aria-pressed={value === opt.value}
          className={
            value === opt.value
              ? 'rounded-full bg-accent px-3 py-1.5 text-sm font-medium text-on-accent'
              : 'rounded-full bg-surface px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft'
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
    <p className="mt-4 rounded-lg border border-accent bg-accent/20 px-4 py-3 text-base text-ink">
      {message || 'Add your city on your Profile to filter by distance.'}
    </p>
  );
}
