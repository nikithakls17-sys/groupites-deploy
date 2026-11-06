import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import SideNav from './components/SideNav';
import Home from './pages/Home';
import Cards from './pages/Cards';
import Feed from './pages/Feed';
import UserProfile from './pages/UserProfile';
import Messages from './pages/Messages';
import Find from './pages/Find';
import Interests from './pages/Interests';
import Settings from './pages/Settings';
import Login from './pages/Login';
import SignUp from './pages/SignUp';
import { disconnectSocket } from './services/socket';
import { authHeaders } from './utils/auth';
import { applyTheme, getStoredTheme } from './utils/theme';

// Lazy-loaded so its code only downloads when someone opens their profile.
// (Its place lists come from /api/places one at a time, see utils/places.js.)
const Profile = lazy(() => import('./pages/Profile'));

// Pages only logged-in users can open
const PROTECTED_PAGES = ['cards', 'feed', 'user', 'messages', 'profile', 'interests', 'find'];

// Address bar path for each page. Feed and user profiles hang off /cards
// because they need state (which category / which user) a URL doesn't carry.
const PAGE_PATHS = {
  home: '/',
  login: '/login',
  signup: '/signup',
  cards: '/cards',
  feed: '/cards',
  user: '/cards',
  messages: '/messages',
  find: '/find',
  profile: '/profile',
  interests: '/interests',
  settings: '/settings',
};
const pageFromPath = (path) =>
  Object.keys(PAGE_PATHS).find((p) => PAGE_PATHS[p] === (path.replace(/\/+$/, '') || '/')) || 'home';

function App() {
  const [page, setPage] = useState(() => pageFromPath(window.location.pathname));
  const [feedCategory, setFeedCategory] = useState(null); // which card's feed is open
  const [viewedUserId, setViewedUserId] = useState(null); // whose profile is open from a feed
  const [profileFrom, setProfileFrom] = useState('feed'); // where that profile's Back goes: feed | find
  const [findQuery, setFindQuery] = useState(''); // kept here so Back from a result keeps the search
  const [focusPostId, setFocusPostId] = useState(null); // post picked in Find, highlighted in its feed
  const [postFrom, setPostFrom] = useState('find'); // where that feed's Back goes: find | home (the map)
  const [chatUser, setChatUser] = useState(null); // { id, name } of the open chat on Messages
  const [distance, setDistance] = useState('any'); // shared by Cards and Feed
  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(window.localStorage.getItem('groupites-token'));
  });
  const [theme, setTheme] = useState(getStoredTheme); // main.jsx already applied it

  // Once logged in, use the theme saved on the profile so it follows the user between browsers
  useEffect(() => {
    if (!isLoggedIn) return;
    let cancelled = false;
    axios
      .get('/api/users/me', { headers: authHeaders() })
      .then((res) => {
        if (!cancelled && res.data.theme) setTheme(applyTheme(res.data.theme));
      })
      .catch(() => {}); // pages handle expired tokens themselves
    return () => {
      cancelled = true;
    };
  }, [isLoggedIn]);

  // Applies instantly and saves locally; the profile copy is saved by the Settings page
  const changeTheme = (id) => setTheme(applyTheme(id));

  // Keep the address bar in step with the page, and let Back/Forward change pages
  useEffect(() => {
    const path = PAGE_PATHS[page] || '/';
    if (window.location.pathname !== path) window.history.pushState(null, '', path);
  }, [page]);

  useEffect(() => {
    const onPopState = () => setPage(pageFromPath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Logging in opens Home; signing up opens Profile so new people fill it in first
  const handleLoginSuccess = (token, nextPage = 'home') => {
    window.localStorage.setItem('groupites-token', token);
    setIsLoggedIn(true);
    setPage(nextPage);
  };

  const handleLogout = () => {
    window.localStorage.removeItem('groupites-token');
    disconnectSocket();
    setIsLoggedIn(false);
  };

  // Token missing or expired: log out and send them to sign in again.
  // Stable so pages can list it as an effect dependency.
  const handleUnauthorized = useCallback(() => {
    window.localStorage.removeItem('groupites-token');
    disconnectSocket();
    setIsLoggedIn(false);
    setPage('login');
  }, []);

  const renderPage = () => {
    // Logged out: protected pages fall back to the login page
    const current = !isLoggedIn && PROTECTED_PAGES.includes(page) ? 'login' : page;
    switch (current) {
      case 'cards':
        return (
          <Cards
            distance={distance}
            onDistanceChange={setDistance}
            onEditInterests={() => setPage('interests')}
            onOpenCategory={(category) => {
              setFeedCategory(category);
              setFocusPostId(null);
              setPage('feed');
            }}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'feed':
        if (!feedCategory) return null;
        return (
          <Feed
            category={feedCategory}
            distance={distance}
            onDistanceChange={setDistance}
            focusPostId={focusPostId}
            backLabel={focusPostId && postFrom === 'home' ? 'Back to home' : undefined}
            onBack={() => setPage(focusPostId ? postFrom : 'cards')}
            onOpenProfile={(userId) => {
              setViewedUserId(userId);
              setProfileFrom('feed');
              setPage('user');
            }}
            onMessage={(user) => {
              setChatUser(user);
              setPage('messages');
            }}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'user':
        if (!viewedUserId) return null;
        return (
          <UserProfile
            key={viewedUserId}
            userId={viewedUserId}
            onBack={() => setPage(profileFrom)}
            backLabel={profileFrom === 'find' ? 'Back to search' : 'Back to feed'}
            onMessage={(user) => {
              setChatUser(user);
              setPage('messages');
            }}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'find':
        return (
          <Find
            query={findQuery}
            onQueryChange={setFindQuery}
            onOpenPerson={(userId) => {
              setViewedUserId(userId);
              setProfileFrom('find');
              setPage('user');
            }}
            onOpenPost={(post) => {
              setFeedCategory(post.category);
              setFocusPostId(post.id);
              setPostFrom('find');
              setDistance('any'); // a distance filter could hide the post
              setPage('feed');
            }}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'messages':
        return (
          <Messages
            chatUser={chatUser}
            onOpenChat={setChatUser}
            onCloseChat={() => setChatUser(null)}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'settings':
        return (
          <Settings
            theme={theme}
            onThemeChange={changeTheme}
            isLoggedIn={isLoggedIn}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'interests':
        return <Interests onDone={() => setPage('cards')} onUnauthorized={handleUnauthorized} />;
      case 'login':
        return <Login onLoginSuccess={handleLoginSuccess} onShowSignUp={() => setPage('signup')} />;
      case 'signup':
        return (
          <SignUp
            onSignUpSuccess={(token) => handleLoginSuccess(token, 'profile')}
            onShowLogin={() => setPage('login')}
          />
        );
      case 'profile':
        return (
          <Suspense
            fallback={
              <div className="p-8 text-base text-muted">Loading profile…</div>
            }
          >
            <Profile onEditInterests={() => setPage('interests')} onUnauthorized={handleUnauthorized} />
          </Suspense>
        );
      default:
        return (
          <Home
            isLoggedIn={isLoggedIn}
            onSignUp={() => setPage('signup')}
            onLogin={() => setPage('login')}
            onOpenCards={() => setPage('cards')}
            onOpenMessages={() => setPage('messages')}
            onOpenInterests={() => setPage('interests')}
            onOpenCategory={(category) => {
              setFeedCategory(category);
              setFocusPostId(null);
              setPage('feed');
            }}
            onOpenPost={(post) => {
              setFeedCategory(post.category);
              setFocusPostId(post.id);
              setPostFrom('home');
              setDistance('any'); // a distance filter could hide the post
              setPage('feed');
            }}
            onEditProfile={() => setPage('profile')}
            onUnauthorized={handleUnauthorized}
          />
        );
    }
  };

  return (
    // Phones: the top bar sits above the page. Wider screens: the sidebar sits beside it.
    <div className="flex min-h-screen flex-col bg-page sm:flex-row">
      <SideNav
        page={page}
        setPage={(next) => {
          setChatUser(null); // the Messages link opens the conversation list, not the last chat
          setPage(next);
        }}
        isLoggedIn={isLoggedIn}
        onLogout={handleLogout}
      />
      <main className="min-w-0 flex-1">{renderPage()}</main>
    </div>
  );
}

export default App;
