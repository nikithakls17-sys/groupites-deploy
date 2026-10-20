import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import SideNav from './components/SideNav';
import Home from './pages/Home';
import Cards from './pages/Cards';
import Feed from './pages/Feed';
import UserProfile from './pages/UserProfile';
import Messages from './pages/Messages';
import Interests from './pages/Interests';
import Login from './pages/Login';
import SignUp from './pages/SignUp';
import ChatTest from './pages/ChatTest';
import { disconnectSocket } from './services/socket';

// Lazy-loaded: Profile pulls in the country-state-city dataset,
// which is multiple megabytes. Splitting it into its own chunk means
// that cost is only paid once someone actually opens their profile,
// not on every page load.
const Profile = lazy(() => import('./pages/Profile'));

// Pages only logged-in users can open
const PROTECTED_PAGES = ['cards', 'feed', 'user', 'messages', 'profile', 'interests'];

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
  profile: '/profile',
  interests: '/interests',
};
const pageFromPath = (path) =>
  Object.keys(PAGE_PATHS).find((p) => PAGE_PATHS[p] === (path.replace(/\/+$/, '') || '/')) || 'home';

// TEMPORARY test route: /chat/:userId opens ChatWindow directly (remove once Raja's Messages page is in)
const chatPathMatch = window.location.pathname.match(/^\/chat\/([^/]+)\/?$/);
const initialChatUserId = chatPathMatch ? decodeURIComponent(chatPathMatch[1]) : null;

function App() {
  const [page, setPage] = useState(() => pageFromPath(window.location.pathname));
  const [chatTestUserId, setChatTestUserId] = useState(initialChatUserId);
  const [feedCategory, setFeedCategory] = useState(null); // which card's feed is open
  const [viewedUserId, setViewedUserId] = useState(null); // whose profile is open from a feed
  const [chatUser, setChatUser] = useState(null); // { id, name } of the open chat on Messages
  const [distance, setDistance] = useState('any'); // shared by Cards and Feed
  const [exploring, setExploring] = useState(false); // Cards: all categories instead of just my interests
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

  // Keep the address bar in step with the page, and let Back/Forward change pages
  useEffect(() => {
    if (chatTestUserId) return;
    const path = PAGE_PATHS[page] || '/';
    if (window.location.pathname !== path) window.history.pushState(null, '', path);
  }, [page, chatTestUserId]);

  useEffect(() => {
    const onPopState = () => setPage(pageFromPath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleLoginSuccess = (token) => {
    window.localStorage.setItem('groupites-token', token);
    setIsLoggedIn(true);
    setPage('profile');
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
    if (chatTestUserId) return <ChatTest userId={chatTestUserId} onUnauthorized={handleUnauthorized} />;

    // Logged out: protected pages fall back to the login page
    const current = !isLoggedIn && PROTECTED_PAGES.includes(page) ? 'login' : page;
    switch (current) {
      case 'cards':
        return (
          <Cards
            distance={distance}
            onDistanceChange={setDistance}
            exploring={exploring}
            onExploringChange={setExploring}
            onEditInterests={() => setPage('interests')}
            onOpenCategory={(category) => {
              setFeedCategory(category);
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
            onBack={() => setPage('cards')}
            onOpenProfile={(userId) => {
              setViewedUserId(userId);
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
            onBack={() => setPage('feed')}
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
      case 'interests':
        return <Interests onDone={() => setPage('cards')} onUnauthorized={handleUnauthorized} />;
      case 'login':
        return <Login onLoginSuccess={handleLoginSuccess} onShowSignUp={() => setPage('signup')} />;
      case 'signup':
        return <SignUp onSignUpSuccess={handleLoginSuccess} onShowLogin={() => setPage('login')} />;
      case 'profile':
        return (
          <Suspense
            fallback={
              <div className="p-8 text-base text-muted">Loading profile…</div>
            }
          >
            <Profile onUnauthorized={handleUnauthorized} />
          </Suspense>
        );
      default:
        return <Home />;
    }
  };

  return (
    <div className="flex min-h-screen bg-page">
      <SideNav
        page={page}
        setPage={(next) => {
          // Leaving the temporary /chat/:userId view: drop it so the nav works again
          if (chatTestUserId) {
            setChatTestUserId(null);
            window.history.pushState(null, '', '/');
          }
          setChatUser(null); // the Messages link opens the conversation list, not the last chat
          setPage(next);
        }}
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
