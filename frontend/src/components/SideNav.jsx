import { useState } from 'react';

function NavLink({ label, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        active
          ? 'w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-left text-sm font-medium text-white'
          : 'w-full rounded-lg px-4 py-2.5 text-left text-sm font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
      }
    >
      {label}
    </button>
  );
}

export default function SideNav({ page, setPage, isLoggedIn, onLogout, darkMode, setDarkMode }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const go = (key) => {
    setPage(key);
    setMobileOpen(false);
  };

  const navLinks = (
    <>
      <div className="mb-8 flex items-center justify-between">
        <span className="text-lg font-semibold text-gray-900 dark:text-gray-100">Groupites</span>
        <button
          type="button"
          onClick={() => setDarkMode((d) => !d)}
          aria-label="Toggle dark mode"
          className="rounded-full p-2 text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
        >
          {darkMode ? '☀️' : '🌙'}
        </button>
      </div>
      <nav className="flex flex-col gap-1">
        <NavLink label="Home" active={page === 'home'} onClick={() => go('home')} />
        {isLoggedIn ? (
          <>
            <NavLink
              label="Cards"
              active={['cards', 'feed', 'user'].includes(page)}
              onClick={() => go('cards')}
            />
            <NavLink label="Messages" active={page === 'messages'} onClick={() => go('messages')} />
            <NavLink label="Profile" active={page === 'profile'} onClick={() => go('profile')} />
            <NavLink
              label="Log out"
              active={false}
              onClick={() => {
                onLogout();
                go('home');
              }}
            />
          </>
        ) : (
          // Sign up is reached from the Login page, not the nav
          <NavLink
            label="Login"
            active={page === 'login' || page === 'signup'}
            onClick={() => go('login')}
          />
        )}
      </nav>
    </>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3 sm:hidden dark:border-gray-800 dark:bg-gray-900">
        <span className="text-lg font-semibold text-gray-900 dark:text-gray-100">Groupites</span>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
          className="rounded-lg p-2 text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
        >
          ☰
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 sm:hidden">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute inset-y-0 left-0 w-64 bg-white p-6 shadow-xl dark:bg-gray-900">
            {navLinks}
          </div>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-gray-200 bg-white p-6 sm:flex sm:flex-col dark:border-gray-800 dark:bg-gray-900">
        {navLinks}
      </aside>
    </>
  );
}
