import { useState } from 'react';
import axios from 'axios';
import { Bell, Check, KeyRound, MapPin, Monitor, Moon, Palette, ShieldOff, Smile, Sun, UserCheck } from 'lucide-react';
import { MODES, resolveMode, THEMES } from '../utils/theme';
import { authHeaders } from '../utils/auth';
import { ICON } from '../components/icons';
import BlockedUsers from '../components/BlockedUsers';
import VerifyEmail from '../components/VerifyEmail';
import ChangePassword from '../components/ChangePassword';
import LocationSettings from '../components/LocationSettings';
import CharacterBuilder from '../components/CharacterBuilder';
import NotificationSettings from '../components/NotificationSettings';
import { startTour } from '../components/Tour';

// One section at a time, picked from the menu on the left (a row of tabs on phones), so nothing
// needs long scrolling. #password, #location ... in the address open that section directly.
const SECTIONS = [
  { id: 'character', label: 'My character', icon: Smile, needsLogin: true, intro: 'Your stick figure on your profile, posts, chats and the map.' },
  { id: 'email', label: 'University email', icon: UserCheck, needsLogin: true, intro: 'Your Verified student badge: verify a university email to create posts, or remove it.' },
  { id: 'password', label: 'Password', icon: KeyRound, needsLogin: true, intro: 'Change the password you log in with.' },
  { id: 'location', label: 'Location', icon: MapPin, needsLogin: true, intro: 'Used for distance filters, Surprise me and the nearby map.' },
  { id: 'notifications', label: 'Notifications', icon: Bell, needsLogin: true, intro: 'Choose what you’re told about. Switched-off kinds aren’t sent at all.' },
  { id: 'appearance', label: 'Appearance', icon: Palette, needsLogin: false, intro: 'Pick light or dark and a colour theme. It applies straight away.' },
  { id: 'privacy', label: 'Blocked people', icon: ShieldOff, needsLogin: true, intro: 'They can’t message you and don’t show up in your feeds or search.' },
];
const MODE_ICONS = { light: Sun, dark: Moon, system: Monitor };

// A tiny mock of the app in the theme's own colours, light or dark. data-theme / data-mode on the
// box scope the theme variables to it.
function ThemePreview({ id, mode }) {
  return (
    <div data-theme={id} data-mode={mode} className="flex h-24 overflow-hidden rounded-lg border border-line bg-page" aria-hidden="true">
      <div className="flex w-10 flex-col gap-1.5 bg-sidebar p-2">
        <span className="h-1.5 rounded-full bg-on-sidebar opacity-80" />
        <span className="h-1.5 rounded-full bg-accent" />
        <span className="h-1.5 rounded-full bg-on-sidebar opacity-40" />
      </div>
      <div className="flex-1 p-2.5">
        <div className="rounded-md border border-line bg-surface p-2">
          <p className="text-xs font-semibold text-ink">Heading</p>
          <p className="text-[11px] text-muted">Muted text</p>
          <div className="mt-1.5 flex gap-1">
            <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] text-on-primary">Button</span>
            <span className="rounded-full bg-soft px-1.5 py-0.5 text-[10px] text-on-soft">Chip</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Appearance({ theme, mode, onThemeChange, onModeChange, isLoggedIn, onUnauthorized }) {
  const [error, setError] = useState('');
  const shownMode = resolveMode(mode);

  // Applies at once and is remembered on this browser; saved on the account when logged in
  const save = async (changes) => {
    setError('');
    if (!isLoggedIn) return;
    try {
      await axios.put('/api/users/me/theme', changes, { headers: authHeaders() });
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError('Applied on this browser, but we could not save it to your account.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-surface p-5 ring-1 ring-line">
        <h3 className="text-sm font-semibold text-ink">Mode</h3>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Light or dark">
          {MODES.map((m) => {
            const Icon = MODE_ICONS[m.value];
            const on = m.value === mode;
            return (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  onModeChange(m.value);
                  save({ mode: m.value });
                }}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium ring-1 transition ${
                  on ? 'bg-primary text-on-primary ring-primary' : 'bg-surface text-ink ring-line hover:bg-soft'
                }`}
              >
                <Icon {...ICON} size={18} />
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl bg-surface p-5 ring-1 ring-line">
        <h3 className="text-sm font-semibold text-ink">Theme</h3>
        <p className="mt-0.5 text-xs text-muted">Every theme has a light and a dark version. Previews show the {shownMode} one.</p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {THEMES.map((t) => {
            const current = t.id === theme;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  onThemeChange(t.id);
                  save({ theme: t.id });
                }}
                aria-pressed={current}
                className={`rounded-xl border bg-surface p-3 text-left transition hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  current ? 'border-primary ring-1 ring-primary' : 'border-line'
                }`}
              >
                <ThemePreview id={t.id} mode={shownMode} />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink">{t.name}</span>
                  {current && (
                    <span className="flex items-center gap-1 text-xs font-medium text-primary">
                      <Check {...ICON} size={14} />
                      Current
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-muted">{t.description}</p>
              </button>
            );
          })}
        </div>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}

export default function Settings({ theme, onThemeChange, mode, onModeChange, isLoggedIn, onUnauthorized, initialSection }) {
  const sections = SECTIONS.filter((s) => isLoggedIn || !s.needsLogin);
  const fromHash = () => sections.find((s) => `#${s.id}` === window.location.hash)?.id;
  const [active, setActive] = useState(() => initialSection || fromHash() || sections[0].id);
  const section = sections.find((s) => s.id === active) || sections[0];

  const open = (id) => {
    setActive(id);
    window.history.replaceState(null, '', `${window.location.pathname}#${id}`);
  };

  return (
    <div className="min-h-screen bg-page px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-ink">Settings</h1>
            <p className="mt-1 text-muted">Your account, verification and how Groupites looks.</p>
          </div>
          {isLoggedIn && (
            <button type="button" onClick={startTour} className="min-h-10 rounded-lg px-3 py-2 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft">
              Replay the tour
            </button>
          )}
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-10">
          <nav aria-label="Settings sections" className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:overflow-visible lg:px-0">
            <ul className="flex gap-1 lg:flex-col">
              {sections.map((s) => {
                const Icon = s.icon;
                const on = s.id === section.id;
                return (
                  <li key={s.id} className="shrink-0">
                    <button
                      type="button"
                      onClick={() => open(s.id)}
                      aria-current={on ? 'page' : undefined}
                      className={`flex w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                        on ? 'bg-surface text-ink shadow-sm ring-1 ring-line' : 'text-muted hover:bg-surface hover:text-ink'
                      }`}
                    >
                      <Icon {...ICON} size={18} className={on ? 'text-primary' : ''} />
                      {s.label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          <section aria-labelledby="settings-section-title" className="min-w-0">
            <h2 id="settings-section-title" className="text-h3 text-ink">
              {section.label}
            </h2>
            <p className="mt-1 text-sm text-muted">{section.intro}</p>
            <div className="mt-5 max-w-2xl">
              {section.id === 'character' && <CharacterBuilder onUnauthorized={onUnauthorized} />}
              {section.id === 'email' && <VerifyEmail onUnauthorized={onUnauthorized} />}
              {section.id === 'password' && <ChangePassword onUnauthorized={onUnauthorized} />}
              {section.id === 'location' && <LocationSettings onUnauthorized={onUnauthorized} />}
              {section.id === 'notifications' && <NotificationSettings onUnauthorized={onUnauthorized} />}
              {section.id === 'appearance' && (
                <Appearance
                  theme={theme}
                  mode={mode}
                  onThemeChange={onThemeChange}
                  onModeChange={onModeChange}
                  isLoggedIn={isLoggedIn}
                  onUnauthorized={onUnauthorized}
                />
              )}
              {section.id === 'privacy' && (
                <div className="rounded-2xl bg-surface p-5 ring-1 ring-line">
                  <BlockedUsers bare onUnauthorized={onUnauthorized} />
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
