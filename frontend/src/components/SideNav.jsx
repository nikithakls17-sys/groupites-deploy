import Logo from './Logo';
import { House, Info, Lock, LogIn, MessageCircle, MessageSquareHeart, Plus, Search, Settings, User } from 'lucide-react';
import { openFeedback } from './FeedbackButton';
import { ICON } from './icons';

// The 5 tabs. Every page belongs to one of them, so the right tab lights up wherever you are
// (and nothing is unreachable: Me links to everything that isn't a tab of its own).
const TABS = [
  { key: 'home', label: 'Home', icon: House, pages: ['home'] },
  { key: 'find', label: 'Find', icon: Search, pages: ['find', 'cards', 'myposts', 'feed', 'user', 'post', 'university'], locked: true },
  { key: 'newpost', label: 'Post', icon: Plus, pages: ['newpost'], locked: true },
  { key: 'messages', label: 'Chats', icon: MessageCircle, pages: ['messages'], locked: true, badge: 'messages' },
  {
    key: 'me',
    label: 'Me',
    icon: User,
    pages: ['me', 'profile', 'character', 'interests', 'wishes', 'notifications', 'myplans', 'connections', 'settings', 'admin', 'verify'],
    badge: 'me',
  },
];

// Find's options: a menu that opens when you point at Find in the desktop side menu (the same as the toggle on the page)
const FIND_OPTIONS = [
  ['find', 'Search'],
  ['cards', 'Cards'],
  ['myposts', 'My posts'],
  ['university', 'University'],
];

// About has its own menu item, so no tab lights up there
const tabOf = (page) => (page === 'about' ? null : TABS.find((t) => t.pages.includes(page))?.key || 'home');

const LOCKED_TITLE = 'Finish your profile and skills & interests first';

function Badge({ count, active }) {
  if (!count) return null;
  return (
    <span
      aria-label={`${count} new`}
      className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ${active ? 'bg-on-accent text-accent' : 'bg-accent text-on-accent'}`}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

// Desktop: one row of the side menu
function SideLink({ tab, active, locked, count, onClick }) {
  const Icon = tab.icon;
  if (tab.key === 'newpost') {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={locked}
        title={locked ? LOCKED_TITLE : undefined}
        aria-current={active ? 'page' : undefined}
        className="my-2 flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary shadow-sm hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus {...ICON} />
        Post
        {locked && <Lock {...ICON} size={14} />}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={locked}
      title={locked ? LOCKED_TITLE : undefined}
      aria-current={active ? 'page' : undefined}
      className={
        active
          ? 'flex w-full items-center gap-3 rounded-lg bg-accent px-4 py-2.5 text-left text-sm font-medium text-on-accent'
          : 'flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-left text-sm font-medium text-on-sidebar hover:bg-sidebar-hover disabled:cursor-not-allowed disabled:opacity-50'
      }
    >
      <Icon {...ICON} />
      <span className="flex-1">{tab.label}</span>
      {locked ? <Lock {...ICON} size={14} /> : <Badge count={count} active={active} />}
    </button>
  );
}

// Phone: one button of the bottom bar. Post is the big round one in the middle.
function BottomLink({ tab, active, locked, count, onClick }) {
  const Icon = tab.icon;
  if (tab.key === 'newpost') {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={locked}
        aria-label="Post"
        aria-current={active ? 'page' : undefined}
        className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-on-primary shadow-lg ring-4 ring-page disabled:opacity-50"
      >
        <Plus {...ICON} size={28} />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={locked}
      aria-current={active ? 'page' : undefined}
      className={`relative mx-0.5 flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium disabled:opacity-40 ${active ? 'bg-accent text-on-accent' : 'text-on-sidebar'}`}
    >
      <Icon {...ICON} size={22} />
      {tab.label}
      {count > 0 && (
        <span className="absolute left-1/2 top-1 ml-2">
          <Badge count={count} />
        </span>
      )}
    </button>
  );
}

export default function SideNav({ page, setPage, isLoggedIn, setupLocked = false, badges = {} }) {
  const current = tabOf(page);
  const counts = {
    messages: badges.messages || 0,
    // Me: connection requests and new notifications (messages have their own Chats badge)
    me: (badges.connections || 0) + Math.max(0, (badges.notifications || 0) - (badges.messages || 0)),
  };

  const loggedOutTabs = [
    TABS[0],
    { key: 'login', label: 'Log in', icon: LogIn, pages: ['login', 'signup'] },
    { key: 'settings', label: 'Settings', icon: Settings, pages: ['settings'] },
  ];
  const tabs = isLoggedIn ? TABS : loggedOutTabs;
  const isActive = (tab) => (isLoggedIn ? current === tab.key : tab.pages.includes(page));
  const props = (tab) => ({
    tab,
    active: isActive(tab),
    locked: isLoggedIn && setupLocked && Boolean(tab.locked),
    count: tab.badge ? counts[tab.badge] : 0,
    onClick: () => setPage(tab.key),
  });

  return (
    <>
      {/* Phone top bar */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-sidebar px-4 sm:hidden">
        <Logo onColor size={38} wordSize={24} className="text-on-sidebar" />
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPage('about')}
            aria-label="About Groupites"
            aria-current={page === 'about' ? 'page' : undefined}
            className={`flex h-10 w-10 items-center justify-center rounded-full ${page === 'about' ? 'bg-accent text-on-accent' : 'text-on-sidebar hover:bg-sidebar-hover'}`}
          >
            <Info {...ICON} size={22} />
          </button>
          <button type="button" onClick={openFeedback} aria-label="Feedback" aria-haspopup="dialog" className="flex h-10 w-10 items-center justify-center rounded-full text-on-sidebar hover:bg-sidebar-hover">
            <MessageSquareHeart {...ICON} size={22} />
          </button>
        </div>
      </div>

      {/* Phone bottom bar */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-line bg-sidebar px-2 pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        {tabs.map((tab) => (
          <BottomLink key={tab.key} {...props(tab)} />
        ))}
      </nav>

      {/* Desktop side menu */}
      <aside className="hidden w-64 shrink-0 border-r border-line bg-sidebar p-6 sm:flex sm:flex-col">
        <div className="mb-8">
          <Logo onColor stacked size={64} wordSize={30} className="text-on-sidebar" />
        </div>
        <nav aria-label="Main" className="flex flex-col gap-1">
          {tabs.map((tab) => (
            <div key={tab.key} className={tab.key === 'find' ? 'group relative' : undefined}>
              <SideLink {...props(tab)} />
              {/* Find's options: a small menu that opens when the pointer is on Find (or it has keyboard focus) */}
              {tab.key === 'find' && isLoggedIn && !setupLocked && (
                <div className="invisible absolute left-full top-0 z-50 pl-3 opacity-0 transition-opacity duration-150 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                  <ul aria-label="Find options" className="w-44 rounded-xl bg-sidebar p-1.5 shadow-xl ring-1 ring-on-sidebar/15">
                    {FIND_OPTIONS.map(([key, label]) => (
                      <li key={key}>
                        <button
                          type="button"
                          onClick={() => setPage(key)}
                          aria-current={page === key ? 'page' : undefined}
                          className={`w-full rounded-lg px-3 py-2 text-left text-sm ${page === key ? 'bg-accent font-semibold text-on-accent' : 'text-on-sidebar hover:bg-sidebar-hover'}`}
                        >
                          {label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ))}
        </nav>
        {/* Separate from the five tabs: About and Feedback, on every page */}
        <nav aria-label="More" className="mt-6 flex flex-col gap-1 border-t border-on-sidebar/20 pt-4">
          <SideLink tab={{ key: 'about', label: 'About', icon: Info }} active={page === 'about'} onClick={() => setPage('about')} />
          <SideLink tab={{ key: 'feedback', label: 'Feedback', icon: MessageSquareHeart }} active={false} onClick={openFeedback} />
        </nav>
      </aside>
    </>
  );
}
