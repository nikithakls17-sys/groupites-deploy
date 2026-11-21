import { useState } from 'react';
import axios from 'axios';
import { Check } from 'lucide-react';
import { THEMES } from '../utils/theme';
import { authHeaders } from '../utils/auth';
import { ICON } from '../components/icons';
import BlockedUsers from '../components/BlockedUsers';
import VerifyEmail from '../components/VerifyEmail';
import ChangePassword from '../components/ChangePassword';
import LocationSettings from '../components/LocationSettings';

// A tiny mock of the app drawn in the theme's own colours. The data-theme
// attribute scopes the theme variables to this box only.
function ThemePreview({ id }) {
  return (
    <div data-theme={id} className="flex h-32 overflow-hidden rounded-xl border border-line bg-page" aria-hidden="true">
      <div className="flex w-12 flex-col gap-1.5 bg-sidebar p-2">
        <span className="h-2 rounded-full bg-on-sidebar opacity-80" />
        <span className="h-2 rounded-full bg-accent" />
        <span className="h-2 rounded-full bg-on-sidebar opacity-40" />
      </div>
      <div className="flex-1 p-3">
        <div className="rounded-lg border border-line bg-surface p-2.5">
          <p className="text-xs font-semibold text-ink">Heading</p>
          <p className="text-xs text-muted">Muted text</p>
          <div className="mt-2 flex gap-1.5">
            <span className="rounded-md bg-primary px-2 py-0.5 text-xs text-on-primary">Button</span>
            <span className="rounded-full bg-soft px-2 py-0.5 text-xs text-on-soft">Chip</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// Pick a colour theme. It applies straight away, is remembered on this
// browser, and is saved to the profile when logged in.
export default function Settings({ theme, onThemeChange, isLoggedIn, onUnauthorized }) {
  const [error, setError] = useState('');

  const pick = async (id) => {
    onThemeChange(id);
    setError('');
    if (!isLoggedIn) return;
    try {
      await axios.put('/api/users/me/theme', { theme: id }, { headers: authHeaders() });
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError('Theme applied on this browser, but we could not save it to your profile.');
    }
  };

  return (
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl">
        <h1 className="text-ink">Settings</h1>
        <p className="mt-1 text-muted">Your account, verification and how Groupites looks.</p>

        {isLoggedIn && (
          <section aria-labelledby="verify-heading">
            <h2 id="verify-heading" className="mt-8 text-h3 text-ink">
              Student verification
            </h2>
            <div className="mt-4">
              <VerifyEmail onUnauthorized={onUnauthorized} />
            </div>
          </section>
        )}

        {isLoggedIn && (
          <section aria-labelledby="password-heading">
            <h2 id="password-heading" className="mt-8 text-h3 text-ink">
              Change password
            </h2>
            <div className="mt-4">
              <ChangePassword onUnauthorized={onUnauthorized} />
            </div>
          </section>
        )}

        {isLoggedIn && (
          <section aria-labelledby="location-heading">
            <h2 id="location-heading" className="mt-8 text-h3 text-ink">
              Location
            </h2>
            <p className="mt-1 text-sm text-muted">Used for distance filters, Surprise Me and the nearby map.</p>
            <div className="mt-4">
              <LocationSettings onUnauthorized={onUnauthorized} />
            </div>
          </section>
        )}

        <h2 className="mt-8 text-h3 text-ink">Theme</h2>
        <p className="mt-1 text-sm text-muted">Your pick is saved for next time.</p>
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
        <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {THEMES.map((t) => {
            const current = t.id === theme;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => pick(t.id)}
                aria-pressed={current}
                className={`rounded-2xl border bg-surface p-4 text-left transition hover:-translate-y-0.5 hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  current ? 'border-primary ring-1 ring-primary' : 'border-line'
                }`}
              >
                <ThemePreview id={t.id} />
                <div className="mt-3 flex items-center justify-between gap-2">
                  <h3 className="text-ink">{t.name}</h3>
                  {current && (
                    <span className="flex items-center gap-1 text-xs font-medium text-primary">
                      <Check {...ICON} size={16} />
                      Current
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted">{t.description}</p>
              </button>
            );
          })}
        </div>

        {isLoggedIn && <BlockedUsers onUnauthorized={onUnauthorized} />}
      </div>
    </div>
  );
}
