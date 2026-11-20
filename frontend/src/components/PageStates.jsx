import { CloudOff, LoaderCircle, RefreshCw, TriangleAlert } from 'lucide-react';
import { ICON } from './icons';

// Loading, empty and error states, shared by Home, the nearby map, the feed and the post page

// The server couldn't be reached at all: it's down or restarting, or the internet dropped.
// The dev proxy answers 502 then; a deployed app gets no answer.
const isServerDown = (err) => !err?.response || [502, 503, 504].includes(err.response.status);

// A spinner with what's loading. role="status" lets screen readers announce it.
export function Loading({ label, className = 'mt-4' }) {
  return (
    <div role="status" className={`flex items-center gap-2 text-muted ${className}`}>
      <LoaderCircle {...ICON} size={20} className="shrink-0 animate-spin motion-reduce:animate-none" />
      <span>{label}</span>
    </div>
  );
}

// Nothing here yet: what's missing, and a button for the next step (action: { label, onClick })
export function EmptyState({ icon: Icon, title, children, action, className = 'mt-4' }) {
  return (
    <div className={`rounded-2xl bg-surface p-8 text-center shadow-sm ring-1 ring-line ${className}`}>
      {Icon && (
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-soft text-primary">
          <Icon {...ICON} />
        </span>
      )}
      <p className={`font-medium text-ink ${Icon ? 'mt-3' : ''}`}>{title}</p>
      {children && <p className="mt-1 text-muted">{children}</p>}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

// Loading failed. error: the axios error; what: what didn't load, e.g. "your posts".
// When the server is down it says so in plain words; either way "Try again" retries.
export function LoadError({ error, what, onRetry, className = 'mt-4' }) {
  const down = isServerDown(error);
  const Icon = down ? CloudOff : TriangleAlert;
  return (
    <div role="alert" className={`rounded-2xl bg-surface p-8 text-center shadow-sm ring-1 ring-line ${className}`}>
      <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-danger-soft text-danger">
        <Icon {...ICON} />
      </span>
      <p className="mt-3 font-medium text-ink">{down ? 'Can’t reach Groupites right now' : `Couldn’t load ${what}`}</p>
      <p className="mt-1 text-muted">
        {down
          ? 'The server may be down, or your internet connection dropped. Try again in a moment.'
          : 'Something went wrong on our side. Please try again.'}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-soft"
        >
          <RefreshCw {...ICON} size={16} />
          Try again
        </button>
      )}
    </div>
  );
}
