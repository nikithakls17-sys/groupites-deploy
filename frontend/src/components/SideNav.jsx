import { useState } from 'react';
import { Bell, Heart, House, LayoutGrid, Lock, LogIn, LogOut, Menu, MessageCircle, Moon, Search, Settings, ShieldCheck, Sparkles, User } from 'lucide-react';
import { ICON } from './icons';

// locked: shown greyed out with a padlock until setup (profile, then skills) is done
// badge: number of new things (unread messages, new likes); nothing shows at 0
function NavLink({ label, icon: Icon, active, onClick, locked = false, badge = 0 }) {
  if (locked) {
    return (
      <button
        type="button"
        disabled
        title="Finish your profile and skills & interests first"
        className="flex w-full cursor-not-allowed items-center gap-3 rounded-lg px-4 py-2.5 text-left text-sm font-medium text-on-sidebar opacity-50"
      >
        <Icon {...ICON} />
        <span className="flex-1">{label}</span>
        <Lock {...ICON} size={14} />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        active
          ? 'flex w-full items-center gap-3 rounded-lg bg-accent px-4 py-2.5 text-left text-sm font-medium text-on-accent'
          : 'flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-left text-sm font-medium text-on-sidebar hover:bg-sidebar-hover'
      }
    >
      <Icon {...ICON} />
      {label}
      {badge > 0 && (
        <span
          aria-label={`${badge} new`}
          className={`ml-auto rounded-full px-2 py-0.5 text-xs font-semibold ${
            active ? 'bg-on-accent text-accent' : 'bg-accent text-on-accent'
          }`}
        >
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </button>
  );
}

// Dark mode on/off for every page, logged in or not (App saves it)
function DarkModeSwitch({ on, onToggle }) {
  return (
    <div className="mt-6 border-t border-sidebar-hover pt-4">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={onToggle}
        className="flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-left text-sm font-medium text-on-sidebar hover:bg-sidebar-hover"
      >
        <Moon {...ICON} />
        <span className="flex-1">Dark mode</span>
        <span
          aria-hidden="true"
          className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors motion-reduce:transition-none ${
            on ? 'justify-end bg-accent' : 'justify-start bg-sidebar-hover'
          }`}
        >
          <span className={`h-5 w-5 rounded-full shadow-sm ${on ? 'bg-on-accent' : 'bg-on-sidebar'}`} />
        </span>
      </button>
    </div>
  );
}

export default function SideNav({
  page,
  setPage,
  isLoggedIn,
  setupLocked = false,
  badges = {},
  isAdmin = false,
  onLogout,
  darkMode = false,
  onToggleDarkMode,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const go = (key) => {
    setPage(key);
    setMobileOpen(false);
  };

  // Everything new in one number: unread messages, new likes, new interested people
  const totalNew = (badges.messages || 0) + (badges.matches || 0) + (badges.interested || 0);

  const navLinks = (
    <>
      <div className="mb-8">
        <span className="text-lg font-semibold tracking-heading text-on-sidebar">Groupites</span>
      </div>
      <nav className="flex flex-col gap-1">
        <NavLink label="Home" icon={House} active={page === 'home'} onClick={() => go('home')} />
        {isLoggedIn ? (
          <>
            <NavLink label="Find" icon={Search} active={page === 'find'} locked={setupLocked} onClick={() => go('find')} />
            <NavLink
              label="Cards"
              icon={LayoutGrid}
              locked={setupLocked}
              active={['cards', 'feed', 'user'].includes(page)}
              onClick={() => go('cards')}
            />
            <NavLink label="Skills & Interests" icon={Sparkles} active={page === 'interests'} onClick={() => go('interests')} />
            <NavLink
              label="Matches"
              icon={Heart}
              active={page === 'matches'}
              locked={setupLocked}
              badge={badges.matches}
              onClick={() => go('matches')}
            />
            <NavLink
              label="Messages"
              icon={MessageCircle}
              active={page === 'messages'}
              locked={setupLocked}
              badge={badges.messages}
              onClick={() => go('messages')}
            />
            <NavLink
              label="Notifications"
              icon={Bell}
              active={page === 'notifications'}
              locked={setupLocked}
              badge={totalNew}
              onClick={() => go('notifications')}
            />
            <NavLink label="Profile" icon={User} active={page === 'profile'} onClick={() => go('profile')} />
            <NavLink label="Settings" icon={Settings} active={page === 'settings'} onClick={() => go('settings')} />
            {/* Only our team's admin accounts: review posts held back by moderation */}
            {isAdmin && <NavLink label="Admin" icon={ShieldCheck} active={page === 'admin'} onClick={() => go('admin')} />}
            <NavLink
              label="Log out"
              icon={LogOut}
              active={false}
              onClick={() => {
                onLogout();
                go('home');
              }}
            />
          </>
        ) : (
          // Sign up is reached from the Login page, not the nav
          <>
            <NavLink
              label="Login"
              icon={LogIn}
              active={page === 'login' || page === 'signup'}
              onClick={() => go('login')}
            />
            <NavLink label="Settings" icon={Settings} active={page === 'settings'} onClick={() => go('settings')} />
          </>
        )}
      </nav>
      {onToggleDarkMode && <DarkModeSwitch on={darkMode} onToggle={onToggleDarkMode} />}
    </>
  );

  return (
    <>
      {/* Mobile top bar: stays at the top while the page scrolls under it */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-sidebar px-4 py-3 sm:hidden">
        <span className="text-lg font-semibold tracking-heading text-on-sidebar">Groupites</span>
        <div className="flex items-center gap-1">
          {isLoggedIn && !setupLocked && (
            <button
              type="button"
              onClick={() => go('find')}
              aria-label="Find posts and people"
              className="rounded-lg p-2 text-on-sidebar hover:bg-sidebar-hover"
            >
              <Search {...ICON} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            className="rounded-lg p-2 text-on-sidebar hover:bg-sidebar-hover"
          >
            <Menu {...ICON} />
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 sm:hidden">
          <div
            className="absolute inset-0 bg-scrim"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute inset-y-0 left-0 w-64 bg-sidebar p-6 shadow-xl">
            {navLinks}
          </div>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-line bg-sidebar p-6 sm:flex sm:flex-col">
        {navLinks}
      </aside>
    </>
  );
}

