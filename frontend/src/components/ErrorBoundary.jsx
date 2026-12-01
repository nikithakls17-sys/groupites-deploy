import { Component } from 'react';

// If a page crashes, show a friendly message instead of a blank screen.
// After we publish a new version, a tab that was already open may ask for a code file that no
// longer exists ("Failed to fetch dynamically imported module"): then we reload once, quietly,
// to get the new version.
const RELOADED = 'groupites-reloaded-for-update';
const isOldVersion = (err) => /dynamically imported module|Importing a module script failed|error loading dynamically imported|Loading chunk|ChunkLoadError/i.test(String(err?.message || err));

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Groupites hit an error:', error, info?.componentStack);
    if (isOldVersion(error)) {
      let already = false;
      try {
        already = window.sessionStorage.getItem(RELOADED) === '1';
        window.sessionStorage.setItem(RELOADED, '1');
      } catch {
        /* private mode: just show the message */
      }
      if (!already) window.location.reload();
    }
  }

  componentDidUpdate(prev) {
    // Moving to another page clears the error
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    const update = isOldVersion(this.state.error);
    return (
      <div role="alert" className="mx-auto my-12 max-w-md rounded-2xl bg-surface p-6 text-center shadow-sm ring-1 ring-line">
        <h2 className="text-h3 text-ink">{update ? 'Groupites was updated' : 'Something went wrong on this page'}</h2>
        <p className="mt-2 text-base text-muted">
          {update ? 'Reload to get the newest version.' : 'Sorry about that. Reloading usually fixes it, and the rest of Groupites still works.'}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => window.location.reload()} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary-hover">
            Reload
          </button>
          {!update && (
            <button type="button" onClick={() => (window.location.href = '/')} className="rounded-lg px-4 py-2 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft">
              Go to Home
            </button>
          )}
        </div>
      </div>
    );
  }
}
