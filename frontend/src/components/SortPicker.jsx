import { ArrowDownUp } from 'lucide-react';
import { ICON } from './icons';

// "Sort by" picker for category feeds. Values match the backend's ?sort= parameter.
const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'interested', label: 'Most Interested' },
  { value: 'nearest', label: 'Nearest' },
];

export default function SortPicker({ value, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="flex items-center gap-1.5 text-sm font-medium text-ink">
        <ArrowDownUp {...ICON} />
        Sort by:
      </span>
      {SORT_OPTIONS.map((opt) => (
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
