import { lazy, Suspense, useEffect, useState } from 'react';
import SideNav from './components/SideNav';
import Home from './pages/Home';
import Cards from './pages/Cards';
import Login from './pages/Login';
import SignUp from './pages/SignUp';

// Lazy-loaded: Profile pulls in the country-state-city dataset,
// which is multiple megabytes. Splitting it into its own chunk means
// that cost is only paid once someone actually opens their profile,
// not on every page load.
const Profile = lazy(() => import('./pages/Profile'));

// Pages only logged-in users can open
const PROTECTED_PAGES = ['cards', 'profile'];

function App() {
  const [page, setPage] = useState('home');
  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(window.localStorage.getItem('groupites-token'));
  });
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    const stored = window.localStorage.getItem('groupites-theme');
    if (stored) return stored === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    window.localStorage.setItem('groupites-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const handleLoginSuccess = (token) => {
    window.localStorage.setItem('groupites-token', token);
    setIsLoggedIn(true);
    setPage('profile');
  };

  const handleLogout = () => {
    window.localStorage.removeItem('groupites-token');
    setIsLoggedIn(false);
  };

  const renderPage = () => {
    // Logged out: Cards/Profile fall back to the login page
    const current = !isLoggedIn && PROTECTED_PAGES.includes(page) ? 'login' : page;
    switch (current) {
      case 'cards':
        return <Cards />;
      case 'login':
        return <Login onLoginSuccess={handleLoginSuccess} onShowSignUp={() => setPage('signup')} />;
      case 'signup':
        return <SignUp onSignUpSuccess={handleLoginSuccess} onShowLogin={() => setPage('login')} />;
      case 'profile':
        return (
          <Suspense
            fallback={
              <div className="p-8 text-sm text-gray-500 dark:text-gray-400">Loading profile…</div>
            }
          >
            <Profile
              onUnauthorized={() => {
                // Token missing or expired: log out and send them to sign in again
                handleLogout();
                setPage('login');
              }}
            />
          </Suspense>
        );
      default:
        return <Home />;
    }
  };

  return (
    <div className="flex min-h-screen bg-gray-50 dark:bg-gray-950">
      <SideNav
        page={page}
        setPage={setPage}
        isLoggedIn={isLoggedIn}
        onLogout={handleLogout}
        darkMode={darkMode}
        setDarkMode={setDarkMode}
      />
      <main className="flex-1">{renderPage()}</main>
    </div>
  );
}

export default App;
