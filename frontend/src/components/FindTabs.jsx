// Find tab: switch between searching and browsing the cards
const VIEWS = [
  ['find', 'Search'],
  ['cards', 'Cards'],
  ['university', 'University'],
];

export default function FindTabs({ page, onChange }) {
  return (
    <div className="px-4 pt-6 sm:px-6 lg:px-8">
      <div role="tablist" aria-label="Find" className="mx-auto flex max-w-5xl gap-2">
        {VIEWS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={page === key}
            onClick={() => onChange(key)}
            className={
              page === key
                ? 'rounded-full bg-primary px-4 py-1.5 text-sm font-medium text-on-primary'
                : 'rounded-full bg-surface px-4 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft'
            }
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
