import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import SideNav from './components/SideNav';
import SetupSteps from './components/SetupSteps';
import Home from './pages/Home';
import Cards from './pages/Cards';
import Feed from './pages/Feed';
import UserProfile from './pages/UserProfile';
import Messages from './pages/Messages';
import Find from './pages/Find';
import Connections from './pages/Connections';
import About from './pages/About';
import MyPlans from './pages/MyPlans';
import MyUniversity from './pages/MyUniversity';
import Tour, { START_TOUR } from './components/Tour';
import Notifications from './pages/Notifications';
import { EMPTY_SEARCH } from './utils/findSearch';
import Interests from './pages/Interests';
import PostPage from './pages/PostPage';
import { Loading } from './components/PageStates';
import Splash from './components/Splash';
import Login from './pages/Login';
import SignUp from './pages/SignUp';
import Verify from './pages/Verify';
import Admin from './pages/Admin';
import NewPost from './pages/NewPost';
import Me from './pages/Me';
import MyPosts from './components/MyPosts';
import FindTabs from './components/FindTabs';
import University from './pages/University';
import NotificationToasts from './components/NotificationToasts';
import FeedbackButton from './components/FeedbackButton';
import { disconnectSocket } from './services/socket';
import { authHeaders } from './utils/auth';
import { applyMode, applyTheme, fromAccount, getStoredMode, getStoredTheme } from './utils/theme';
import useNotifications from './utils/useNotifications';
import ErrorBoundary from './components/ErrorBoundary';

// Lazy-loaded so its code only downloads when someone opens their profile.
// (Its place lists come from /api/places one at a time, see utils/places.js.)
const Profile = lazy(() => import('./pages/Profile'));
// Settings (verification, password, location, themes) is only opened now and then
const Settings = lazy(() => import('./pages/Settings'));

// Pages only logged-in users can open
const PROTECTED_PAGES = ['university', 'character', 'newpost', 'me', 'myposts', 'cards', 'feed', 'user', 'messages', 'profile', 'interests', 'find', 'connections', 'notifications', 'myplans', 'myuniversity', 'post', 'verify', 'admin'];

// Pages that stay locked until setup is done: profile first, then skills & interests
const SETUP_LOCKED_PAGES = ['university', 'newpost', 'cards', 'feed', 'user', 'find', 'messages', 'connections', 'notifications', 'post'];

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
  connections: '/connections',
  notifications: '/notifications',
  profile: '/profile',
  interests: '/interests',
  settings: '/settings',
  verify: '/verify',
  admin: '/admin',
  newpost: '/post',
  me: '/me',
  myposts: '/me/posts',
  character: '/me/character',
  university: '/find/university',
  about: '/about',
  myplans: '/me/plans',
  myuniversity: '/me/university',
};
// Pages not yet built show up in Me later (item by item)
const ME_HIDDEN = ['wishes'];
// A post's own page has its id in the address: /posts/:id
const postIdFromPath = (path) => path.match(/^\/posts\/([0-9a-f]{24})\/?$/i)?.[1] || null;
const pageFromPath = (path) =>
  postIdFromPath(path)
    ? 'post'
    : /^\/matches\/?$/.test(path)
      ? 'connections' // Matches became Connections
    : Object.keys(PAGE_PATHS).find((p) => PAGE_PATHS[p] === (path.replace(/\/+$/, '') || '/')) || 'home';

function App() {
  const [page, setPage] = useState(() => pageFromPath(window.location.pathname));
  const [feedCategory, setFeedCategory] = useState(null); // which card's feed is open
  const [viewedUserId, setViewedUserId] = useState(null); // whose profile is open from a feed
  const [profileFrom, setProfileFrom] = useState('feed'); // where that profile's Back goes: feed | find | connections | post
  const [findSearch, setFindSearch] = useState(EMPTY_SEARCH); // kept here so Back from a result keeps the search
  const [focusPostId, setFocusPostId] = useState(null); // post picked in Find, highlighted in its feed
  const [postFrom, setPostFrom] = useState('find'); // where that feed's Back goes: find | home (the map) | notifications
  const [postPageId, setPostPageId] = useState(() => postIdFromPath(window.location.pathname)); // /posts/:id
  const [postPageFrom, setPostPageFrom] = useState('feed'); // where the post page's Back goes: feed | find | home | cards
  const [cardsShowMine, setCardsShowMine] = useState(false); // Cards page showing "My posts"
  const [chatUser, setChatUser] = useState(null); // { id, name } of the open chat on Messages
  const [chatFrom, setChatFrom] = useState(null); // where the chat was opened from, for its Back button
  const [distance, setDistance] = useState('any'); // shared by Cards and Feed
  const [postDraft, setPostDraft] = useState(null); // pre-fills the Post tab (campus events, Make a wish)
  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(window.localStorage.getItem('groupites-token'));
  });
  const [theme, setTheme] = useState(getStoredTheme); // main.jsx already applied it
  const [mode, setMode] = useState(getStoredMode); // light | dark | system (Settings > Appearance)
  // Onboarding progress from the server: { profile, interests, done, next }; null until known
  const [setup, setSetup] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false); // shows the Admin page (utils/admin.js on the server)
  const [verified, setVerified] = useState(false); // a verified student (from /api/users/me)
  const [uniOnboarding, setUniOnboarding] = useState(false); // step 3 of setup: Me > University
  const [tourOpen, setTourOpen] = useState(false); // the first-time walkthrough
  const tourChecked = useRef(false); // asked the account once this session
  const tourPending = useRef(false); // the account hasn't had the tour yet
  // Still in first-time setup until "Finish setup" is pressed. setup.done turns true as soon as the
  // first skill is added, which used to turn the button into "See my cards" and skip the
  // university step and the tour for every new account.
  const [inSetup, setInSetup] = useState(false);
  const setupLocked = isLoggedIn && setup !== null && !setup.done;
  // Full-screen "Building the name" screen: 'on' | 'leaving' | null. Shown on first load until the
  // API answers (Render's free server can take ~50 s to wake), and for a moment when opening Home.
  const [splash, setSplash] = useState('on');
  const splashTimer = useRef(null);
  const hideSplash = useCallback((afterMs) => {
    clearTimeout(splashTimer.current);
    splashTimer.current = setTimeout(() => {
      setSplash('leaving');
      splashTimer.current = setTimeout(() => setSplash(null), 350);
    }, afterMs);
  }, []);
  const showSplash = (ms) => {
    setSplash('on');
    hideSplash(ms);
  };

  // First load: wait until the server is awake (at least 1.4 s so the name gets built)
  useEffect(() => {
    let stopped = false;
    const startedAt = Date.now();
    const ping = () =>
      axios
        .get('/api/health', { timeout: 15000 })
        .then(() => !stopped && hideSplash(Math.max(0, 1400 - (Date.now() - startedAt))))
        .catch(() => !stopped && setTimeout(ping, 2500));
    ping();
    return () => {
      stopped = true;
    };
  }, [hideSplash]);

  // Once logged in, use the theme saved on the profile so it follows the user between browsers,
  // and find out which setup steps are still to do
  useEffect(() => {
    if (!isLoggedIn) return;
    let cancelled = false;
    axios
      .get('/api/users/me', { headers: authHeaders() })
      .then((res) => {
        if (cancelled) return;
        // Theme and light/dark mode saved on the account follow the user between browsers
        const saved = fromAccount(res.data.theme, res.data.themeMode);
        if (saved.theme) setTheme(applyTheme(saved.theme));
        if (saved.mode) setMode(applyMode(saved.mode));
        setSetup(res.data.setup);
        if (res.data.setup && !res.data.setup.done) setInSetup(true);
        setVerified(Boolean(res.data.verified));
        tourPending.current = !res.data.tourDoneAt;
        // Logging in with setup already done and no tour yet: the walkthrough
        if (!tourChecked.current && res.data.setup?.done) {
          tourChecked.current = true;
          if (!res.data.tourDoneAt) setTourOpen(true);
        }
        setIsAdmin(Boolean(res.data.isAdmin));
      })
      // Pages handle expired tokens themselves; the server still blocks posting until setup is done
      .catch(() => !cancelled && setSetup({ profile: true, interests: true, done: true, next: null }));
    return () => {
      cancelled = true;
    };
  }, [isLoggedIn]);

  // "Replay the tour" (Settings, About) starts it again
  useEffect(() => {
    const open = () => setTourOpen(true);
    window.addEventListener(START_TOUR, open);
    return () => window.removeEventListener(START_TOUR, open);
  }, []);
  const tourNavigate = useCallback((p) => {
    setChatUser(null);
    setPage(p);
  }, []);
  const closeTour = useCallback(() => {
    setTourOpen(false);
    tourPending.current = false;
    axios.put('/api/users/me/tour', { done: true }, { headers: authHeaders() }).catch(() => {});
  }, []);

  // My time zone, for reminders at 8 AM the morning of (Me > My plans)
  useEffect(() => {
    if (!isLoggedIn) return;
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (timezone) axios.put('/api/plans/my-timezone', { timezone }, { headers: authHeaders() }).catch(() => {});
  }, [isLoggedIn]);

  // Re-check after the profile or skills change (stable, so pages can depend on it)
  const refreshSetup = useCallback(() => {
    axios
      .get('/api/users/me', { headers: authHeaders() })
      .then((res) => {
        // Stay on Skills & Interests until they press Finish, even if a locked page was asked for
        setPage((p) => (SETUP_LOCKED_PAGES.includes(p) ? 'interests' : p));
        setSetup(res.data.setup);
        if (res.data.setup && !res.data.setup.done) setInSetup(true);
        setVerified(Boolean(res.data.verified));
        tourPending.current = !res.data.tourDoneAt; // opened when setup ends, not halfway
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

  const changeMode = (value) => setMode(applyMode(value));

  // "Match my device": follow the device when it switches between light and dark
  useEffect(() => {
    if (mode !== 'system' || !window.matchMedia) return undefined;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const follow = () => applyMode('system');
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, [mode]);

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

  // A Message button opens the chat; its Back goes to where you pressed it (the posts, a profile...)
  const BACK_LABELS = { feed: 'Back to posts', post: 'Back to the post', user: 'Back to the profile', connections: 'Back to connections', notifications: 'Back to notifications', home: 'Back to the map', find: 'Back to search', university: 'Back to University' };
  const openChat = (user) => {
    setChatFrom(BACK_LABELS[shownPage] ? { page: shownPage, label: BACK_LABELS[shownPage] } : null);
    setChatUser(user);
    setPage('messages');
  };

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
    setInSetup(false);
    setSetup(null);
    setIsAdmin(false);
    setPage('home');
  };

  // Token missing or expired: log out and send them to sign in again.
  // Stable so pages can list it as an effect dependency.
  const handleUnauthorized = useCallback(() => {
    window.localStorage.removeItem('groupites-token');
    disconnectSocket();
    setIsLoggedIn(false);
    setInSetup(false);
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

  // "Find people to go with" (campus events): open the Post tab with a draft
  const draftPost = (draft) => {
    setPostDraft(draft);
    setPage('newpost');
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
            showMine={cardsShowMine}
            onShowMineChange={setCardsShowMine}
            onOpenPost={(post) => openPostPage(post.id, 'cards')}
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
              openChat(user);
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
            backLabel={postPageFrom === 'find' ? 'Back to search' : postPageFrom === 'home' ? 'Back to home' : postPageFrom === 'myplans' ? 'Back to my plans' : ['cards', 'myposts'].includes(postPageFrom) ? 'Back to my posts' : undefined}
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
              openChat(user);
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
                : profileFrom === 'connections'
                  ? 'Back to connections'
                  : profileFrom === 'post'
                    ? 'Back to post'
                    : 'Back to feed'
            }
            onMessage={(user) => {
              openChat(user);
            }}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'connections':
        return (
          <Connections
            onChanged={badges.refresh}
            onOpenProfile={(userId) => {
              setViewedUserId(userId);
              setProfileFrom('connections');
              setPage('user');
            }}
            onMessage={(user) => {
              openChat(user);
            }}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'notifications':
        return (
          <Notifications
            onOpenMessage={(user) => {
              openChat(user);
            }}
            onOpenConnections={() => setPage('connections')}
            onOpenUniversity={() => setPage('university')}
            onOpenPlans={() => setPage('myplans')}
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
            onOpenChat={(user) => {
              setChatFrom(null); // opened from the chats list: Back goes to the list
              setChatUser(user);
            }}
            backLabel={chatFrom?.label}
            onCloseChat={() => {
              setChatUser(null);
              if (chatFrom) setPage(chatFrom.page);
              setChatFrom(null);
            }}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'settings':
      case 'character':
        return (
          <Suspense fallback={<div className="p-8 text-base text-muted">Loading settings…</div>}>
            <Settings
              theme={theme}
              onThemeChange={changeTheme}
              mode={mode}
              onModeChange={changeMode}
              isLoggedIn={isLoggedIn}
              onUnauthorized={handleUnauthorized}
              key={current}
              initialSection={current === 'character' ? 'character' : undefined}
            />
          </Suspense>
        );
      case 'university':
        return (
          <University
            onDraftPost={draftPost}
            onOpenPost={(post) => openPostPage(post.id, 'find')}
            onVerify={() => setPage('myuniversity')}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'newpost':
        return (
          <NewPost
            key={postDraft ? JSON.stringify(postDraft) : 'blank'}
            draft={postDraft}
            onPosted={(post) => {
              setPostDraft(null);
              openPostPage(post.id, 'myposts');
            }}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'me':
        return (
          <Me
            onOpen={setPage}
            badges={badges}
            isAdmin={isAdmin}
            hidden={ME_HIDDEN}
            onLogout={handleLogout}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'myposts':
        return (
          <div className="min-h-screen bg-page px-4 py-8 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl">
              <MyPosts onGoToCards={() => setPage('cards')} onOpenPost={(post) => openPostPage(post.id, 'myposts')} onUnauthorized={handleUnauthorized} />
            </div>
          </div>
        );
      case 'admin':
        return <Admin onUnauthorized={handleUnauthorized} />;
      case 'verify':
        return <Verify onContinue={() => setPage('profile')} onUnauthorized={handleUnauthorized} />;
      case 'interests':
        return (
          <Interests
            setupMode={setupLocked || inSetup}
            onTagsChange={refreshSetup}
            onDone={(fromSetup) => {
              setInSetup(false);
              // Step 3 of setup (optional): your university, for students who haven't verified yet
              if (fromSetup && !verified) {
                setUniOnboarding(true);
                setPage('myuniversity');
              } else {
                setPage('cards');
                if (fromSetup && tourPending.current) setTourOpen(true); // new members: right after setup
              }
            }}
            onUnauthorized={handleUnauthorized}
          />
        );
      case 'myuniversity':
        return (
          <MyUniversity
            onboarding={uniOnboarding}
            onContinue={() => {
              setUniOnboarding(false);
              setPage('cards');
              if (tourPending.current) setTourOpen(true); // new members: right after setup
            }}
            onOpenEvents={() => setPage('university')}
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
      case 'myplans':
        return <MyPlans onOpenPost={(post) => openPostPage(post.id, 'myplans')} onOpenUniversity={() => setPage('university')} onUnauthorized={handleUnauthorized} />;
      case 'about':
        return <About isLoggedIn={isLoggedIn} onSignUp={() => setPage('signup')} onStart={() => setPage('home')} />;
      case 'signup':
        return (
          <SignUp
            onShowAbout={() => setPage('about')}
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
            onAbout={() => setPage('about')}
            isLoggedIn={isLoggedIn}
            onSignUp={() => setPage('signup')}
            onLogin={() => setPage('login')}
            onOpenCards={() => setPage('cards')}
            onOpenPost={(post) => openPostPage(post.id, 'home')}
            onEditProfile={() => setPage('profile')}
            onDraftPost={draftPost}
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
          setChatFrom(null);
          if (next === 'home' && isLoggedIn && !splash) showSplash(1600); // the logo, then the map
          setPage(next);
        }}
        isLoggedIn={isLoggedIn}
        setupLocked={setupLocked}
        badges={badges}
      />
      {/* Phones: room at the bottom for the tab bar */}
      <main className="min-w-0 flex-1 pb-16 sm:pb-0">
        {isLoggedIn && !setupLocked && ['find', 'cards', 'myposts', 'university'].includes(shownPage) && <FindTabs page={shownPage} onChange={setPage} />}
        {((setupLocked && ['profile', 'interests'].includes(shownPage)) || (uniOnboarding && shownPage === 'myuniversity')) && <SetupSteps setup={setup} university={uniOnboarding} />}
        <ErrorBoundary resetKey={shownPage}>{renderPage()}</ErrorBoundary>
      </main>
      {/* On every page, logged in or not */}
      <FeedbackButton />
      {isLoggedIn && !splash && !setupLocked && (
        <NotificationToasts
          page={shownPage}
          chatUserId={chatUser?.id ? String(chatUser.id) : null}
          handlers={{
            onOpenMessage: openChat,
            onOpenConnections: () => setPage('connections'),
            onOpenUniversity: () => setPage('university'),
            onOpenPlans: () => setPage('myplans'),
            onOpenPost: (post) => {
              setFeedCategory(post.category);
              setFocusPostId(post.id);
              setPostFrom('notifications');
              setDistance('any');
              setPage('feed');
            },
            onChanged: badges.refresh,
          }}
          onUnauthorized={handleUnauthorized}
        />
      )}
      {tourOpen && isLoggedIn && !splash && !setupLocked && !uniOnboarding && <Tour onNavigate={tourNavigate} onClose={closeTour} />}
      {splash && <Splash leaving={splash === 'leaving'} />}
    </div>
  );
}

export default App;

