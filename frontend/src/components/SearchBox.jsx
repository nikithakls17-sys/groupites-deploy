import { Search, X } from 'lucide-react';
import { ICON } from './icons';

// Text box with a search icon and a clear button. Filters as you type.
export default function SearchBox({ id, label, value, onChange, placeholder }) {
  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Search {...ICON} size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input
        id={id}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onChange('')}
        placeholder={placeholder}
        className="block w-full rounded-lg border border-line bg-surface py-2 pl-10 pr-10 text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted hover:bg-soft hover:text-ink"
        >
          <X {...ICON} size={16} />
        </button>
      )}
    </div>
  );
}
