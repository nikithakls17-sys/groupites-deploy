import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import SideNav from './components/SideNav';
import SetupSteps from './components/SetupSteps';
import Home from './pages/Home';
import Cards from './pages/Cards';
import Feed from './pages/Feed';
import UserProfile from './pages/UserProfile';
import Messages from './pages/Messages';
import Find from './pages/Find';
import Matches from './pages/Matches';
import Notifications from './pages/Notifications';
import { EMPTY_SEARCH } from './utils/findSearch';
import Interests from './pages/Interests';
import PostPage from './pages/PostPage';
import { Loading } from './components/PageStates';
import Login from './pages/Login';
import SignUp from './pages/SignUp';
import Verify from './pages/Verify';
import Admin from './pages/Admin';
import { disconnectSocket } from './services/socket';
import { authHeaders } from './utils/auth';
import { applyTheme, DEFAULT_THEME, getStoredTheme } from './utils/theme';
import useNotifications from './utils/useNotifications';

// The side menu's Dark mode switch turns Espresso on, and off again back to the last light theme used
const DARK_THEME = 'espresso';
const LIGHT_THEME_KEY = 'groupites-light-theme';

// Lazy-loaded so its code only downloads when someone opens their profile.
// (Its place lists come from /api/places one at a time, see utils/places.js.)
const Profile = lazy(() => import('./pages/Profile'));
// Settings (verification, password, location, themes) is only opened now and then
const Settings = lazy(() => import('./pages/Settings'));

// Pages only logged-in users can open
const PROTECTED_PAGES = ['cards', 'feed', 'user', 'messages', 'profile', 'interests', 'find', 'matches', 'notifications', 'post', 'verify', 'admin'];

// Pages that stay locked until setup is done: profile first, then skills & interests
const SETUP_LOCKED_PAGES = ['cards', 'feed', 'user', 'find', 'messages', 'matches', 'notifications', 'post'];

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
  matches: '/matches',
  notifications: '/notifications',
  profile: '/profile',
  interests: '/interests',
  settings: '/settings',
  verify: '/verify',
  admin: '/admin',
};
// A post's own page has its id in the address: /posts/:id
const postIdFromPath = (path) => path.match(/^\/posts\/([0-9a-f]{24})\/?$/i)?.[1] || null;
const pageFromPath = (path) =>
  postIdFromPath(path)
    ? 'post'
    : Object.keys(PAGE_PATHS).find((p) => PAGE_PATHS[p] === (path.replace(/\/+$/, '') || '/')) || 'home';

function App() {
  const [page, setPage] = useState(() => pageFromPath(window.location.pathname));
  const [feedCategory, setFeedCategory] = useState(null); // which card's feed is open
  const [viewedUserId, setViewedUserId] = useState(null); // whose profile is open from a feed
  const [profileFrom, setProfileFrom] = useState('feed'); // where that profile's Back goes: feed | find | matches | post
  const [findSearch, setFindSearch] = useState(EMPTY_SEARCH); // kept here so Back from a result keeps the search
  const [focusPostId, setFocusPostId] = useState(null); // post picked in Find, highlighted in its feed
  const [postFrom, setPostFrom] = useState('find'); // where that feed's Back goes: find | home (the map) | notifications
  const [postPageId, setPostPageId] = useState(() => postIdFromPath(window.location.pathname)); // /posts/:id
  const [postPageFrom, setPostPageFrom] = useState('feed'); // where the post page's Back goes: feed | find | home
  const [chatUser, setChatUser] = useState(null); // { id, name } of the open chat on Messages
  const [distance, setDistance] = useState('any'); // shared by Cards and Feed
  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(window.localStorage.getItem('groupites-token'));
  });
  const [theme, setTheme] = useState(getStoredTheme); // main.jsx already applied it
  // Onboarding progress from the server: { profile, interests, done, next }; null until known
  const [setup, setSetup] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false); // shows the Admin page (utils/admin.js on the server)
  const setupLocked = isLoggedIn && setup !== null && !setup.done;

  // Once logged in, use the theme saved on the profile so it follows the user between browsers,
  // and find out which setup steps are still to do
  useEffect(() => {
    if (!isLoggedIn) return;
    let cancelled = false;
    axios
      .get('/api/users/me', { headers: authHeaders() })
      .then((res) => {
        if (cancelled) return;
        if (res.data.theme) setTheme(applyTheme(res.data.theme));
        setSetup(res.data.setup);
        setIsAdmin(Boolean(res.data.isAdmin));
      })
      // Pages handle expired tokens themselves; the server still blocks posting until setup is done
      .catch(() => !cancelled && setSetup({ profile: true, interests: true, done: true, next: null }));
    return () => {
      cancelled = true;
    };
  }, [isLoggedIn]);

  // Re-check after the profile or skills change (stable, so pages can depend on it)
  const refreshSetup = useCallback(() => {
    axios
      .get('/api/users/me', { headers: authHeaders() })
      .then((res) => {
        // Stay on Skills & Interests until they press Finish, even if a locked page was asked for
        setPage((p) => (SETUP_LOCKED_PAGES.includes(p) ? 'interests' : p));
        setSetup(res.data.setup);
        setIsAdmin(Boolean(res.data.isAdmin));
      })
      .catch(() => {});
  }, []);

  // Setup not finished: a locked page shows the step you're on instead
  const shownPage = setupLocked && SETUP_LOCKED_PAGES.includes(page) ? setup.next : page;

  // Unread counts for the side-menu badges (live, and cleared when the page is opened)
  const badges = useNotifications({
    isLoggedIn,
    page: shownPage,
    chatUserId: chatUser?.id ? String(chatUser.id) : null,
  });

  // Applies instantly and saves locally; the profile copy is saved by the Settings page
  const changeTheme = (id) => setTheme(applyTheme(id));

  // Remember the last light theme (from Settings, the profile or this browser) for switching dark mode off
  useEffect(() => {
    if (theme !== DARK_THEME) window.localStorage.setItem(LIGHT_THEME_KEY, theme);
  }, [theme]);

  // Dark mode switch: applies at once, and when logged in it's saved on the profile like a Settings pick,
  // so it's still there after logging out and back in
  const toggleDarkMode = () => {
    const next = theme === DARK_THEME ? window.localStorage.getItem(LIGHT_THEME_KEY) || DEFAULT_THEME : DARK_THEME;
    changeTheme(next);
    if (isLoggedIn) {
      axios.put('/api/users/me/theme', { theme: next }, { headers: authHeaders() }).catch(() => {
        // Not saved on the profile: it still applies on this browser, and Settings can save it later
      });
    }
  };

  // Keep the address bar in step with the page, and let Back/Forward change pages
  useEffect(() => {
    const path = shownPage === 'post' && postPageId ? `/posts/${postPageId}` : PAGE_PATHS[shownPage] || '/';
    if (window.location.pathname !== path) window.history.pushState(null, '', path);
  }, [shownPage, postPageId]);

  useEffect(() => {
    const onPopState = () => {
      setPostPageId(postIdFromPath(window.location.pathname));
      setPage(pageFromPath(window.location.pathname));
    };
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
    setSetup(null);
    setIsAdmin(false);
  };

  // Token missing or expired: log out and send them to sign in again.
  // Stable so pages can list it as an effect dependency.
  const handleUnauthorized = useCallback(() => {
    window.localStorage.removeItem('groupites-token');
    disconnectSocket();
    setIsLoggedIn(false);
    setPage('login');
  }, []);

  // Where Back goes (and what it says) when a post is opened from Find, Home or Notifications
  const postBackLabel =
    focusPostId && postFrom === 'home'
      ? 'Back to home'
      : focusPostId && postFrom === 'notifications'
        ? 'Back to notifications'
        : undefined;
  // A post's own page (/posts/:id); `from` is where its Back link returns: feed | find | home
  const openPostPage = (id, from) => {
    setPostPageId(id);
    setPostPageFrom(from);
    setPage('post');
  };

  const renderPage = () => {
    // Logged out: protected pages fall back to the login page
    const current = !isLoggedIn && PROTECTED_PAGES.includes(shownPage) ? 'login' : shownPage;
    // Don't flash a locked page while we find out where setup is
    if (isLoggedIn && SETUP_LOCKED_PAGES.includes(current) && setup === null) {
      return <Loading label="Loading…" className="p-8" />;
    }
    switch (current) {
      case 'cards':
        return (
          <Cards
            distance={distance}
            onDistanceChange={setDistance}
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
            focusPostId={focusPostId}
            backLabel={postBackLabel}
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
            onOpenPostPage={(id) => openPostPage(id, 'feed')}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'post':
        if (!postPageId) return null;
        return (
          <PostPage
            key={postPageId}
            postId={postPageId}
            backLabel={postPageFrom === 'find' ? 'Back to search' : postPageFrom === 'home' ? 'Back to home' : undefined}
            onBack={(post) => {
              if (postPageFrom !== 'feed') return setPage(postPageFrom);
              if (!post) return setPage('cards');
              setFeedCategory(post.category);
              setPage('feed');
            }}
            onBrowseCards={() => setPage('cards')}
            onOpenProfile={(userId) => {
              setViewedUserId(userId);
              setProfileFrom('post');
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
            backLabel={
              profileFrom === 'find'
                ? 'Back to search'
                : profileFrom === 'matches'
                  ? 'Back to matches'
                  : profileFrom === 'post'
                    ? 'Back to post'
                    : 'Back to feed'
            }
            onMessage={(user) => {
              setChatUser(user);
              setPage('messages');
            }}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'matches':
        return (
          <Matches
            onOpenProfile={(userId) => {
              setViewedUserId(userId);
              setProfileFrom('matches');
              setPage('user');
            }}
            onMessage={(user) => {
              setChatUser(user);
              setPage('messages');
            }}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'notifications':
        return (
          <Notifications
            onOpenMessage={(user) => {
              setChatUser(user);
              setPage('messages');
            }}
            onOpenMatches={() => setPage('matches')}
            onOpenPost={(post) => {
              setFeedCategory(post.category);
              setFocusPostId(post.id);
              setPostFrom('notifications');
              setDistance('any'); // a distance filter could hide the post
              setPage('feed');
            }}
            onChanged={badges.refresh}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'find':
        return (
          <Find
            search={findSearch}
            onSearchChange={setFindSearch}
            onEditProfile={() => setPage('profile')}
            onEditInterests={() => setPage('interests')}
            onOpenPerson={(userId) => {
              setViewedUserId(userId);
              setProfileFrom('find');
              setPage('user');
            }}
            onOpenPost={(post) => openPostPage(post.id, 'find')}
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
          <Suspense fallback={<div className="p-8 text-base text-muted">Loading settings…</div>}>
            <Settings
              theme={theme}
              onThemeChange={changeTheme}
              isLoggedIn={isLoggedIn}
              onUnauthorized={handleUnauthorized}
            />
          </Suspense>
        );
      case 'admin':
        return <Admin onUnauthorized={handleUnauthorized} />;
      case 'verify':
        return <Verify onContinue={() => setPage('profile')} onUnauthorized={handleUnauthorized} />;
      case 'interests':
        return (
          <Interests
            setupMode={setupLocked}
            onTagsChange={refreshSetup}
            onDone={() => setPage('cards')}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'login':
        return (
          <Login
            // Opened a post's link while logged out: go back to that post after logging in
            onLoginSuccess={(token) => handleLoginSuccess(token, page === 'post' && postPageId ? 'post' : 'home')}
            onShowSignUp={() => setPage('signup')}
          />
        );
      case 'signup':
        return (
          <SignUp
            // A university email gets a code first (pages/Verify.jsx); everyone else goes to Profile
            onSignUpSuccess={(token, verification) => handleLoginSuccess(token, verification?.needed ? 'verify' : 'profile')}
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
            <Profile
              setupMode={setupLocked}
              onEditInterests={() => setPage('interests')}
              onSaved={(saved) => {
                setSetup(saved.setup);
                // During setup, saving the profile moves straight on to step 2
                if (saved.setup?.next === 'interests') setPage('interests');
                else if (SETUP_LOCKED_PAGES.includes(page)) setPage('profile');
              }}
              onUnauthorized={handleUnauthorized}
            />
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
            onOpenPost={(post) => openPostPage(post.id, 'home')}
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
        page={shownPage}
        setPage={(next) => {
          setChatUser(null); // the Messages link opens the conversation list, not the last chat
          setPage(next);
        }}
        isLoggedIn={isLoggedIn}
        setupLocked={setupLocked}
        badges={badges}
        isAdmin={isAdmin}
        onLogout={handleLogout}
        darkMode={theme === DARK_THEME}
        onToggleDarkMode={toggleDarkMode}
      />
      <main className="min-w-0 flex-1">
        {setupLocked && ['profile', 'interests'].includes(shownPage) && <SetupSteps setup={setup} />}
        {renderPage()}
      </main>
    </div>
  );
}

export default App;

