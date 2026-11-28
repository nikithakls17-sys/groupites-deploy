import { lazy, Suspense } from 'react';
import { LayoutGrid, MessageCircle, Sparkles } from 'lucide-react';
import { FEED_CATEGORIES } from '../data/taxonomy';
import { Loading } from '../components/PageStates';
import { ICON } from '../components/icons';

// Lazy-loaded: the map library is only downloaded for logged-in people who reach this page
// The 3D map (MapLibre). It falls back to Raja's NearbyMap by itself when WebGL isn't available.
const LivingMap = lazy(() => import('../components/LivingMap'));

const STEPS = [
  {
    icon: Sparkles,
    title: 'Add your skills & interests',
    text: 'Tell people what you do and what you love. Your cards are picked from these.',
  },
  {
    icon: LayoutGrid,
    title: 'Pick a card',
    text: 'Each card is a topic like Tech or Music, with posts from people near you or online.',
  },
  {
    icon: MessageCircle,
    title: 'Post and chat',
    text: 'Share a project or a plan, react and comment, and message the people who want in.',
  },
];

// Logged out: what Groupites is, how it works, and a peek at the cards
function Landing({ onSignUp, onLogin, onAbout }) {
  return (
    <>
      <section className="rounded-2xl bg-primary px-6 py-12 text-center sm:px-10">
        <h1 className="text-on-primary">Find people who share your interests</h1>
        <p className="mx-auto mt-3 max-w-xl text-on-primary/80">
          Groupites connects you with people nearby or online who want to build, play, learn and make things
          together.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={onSignUp}
            className="rounded-lg bg-surface px-5 py-2.5 text-sm font-medium text-ink hover:bg-soft"
          >
            Sign up
          </button>
          <button
            type="button"
            onClick={onLogin}
            className="rounded-lg px-5 py-2.5 text-sm font-medium text-on-primary ring-1 ring-on-primary/40 hover:bg-on-primary/10"
          >
            Log in
          </button>
        </div>
        {onAbout && (
          <button type="button" onClick={onAbout} className="mt-4 text-sm font-medium text-on-primary underline underline-offset-2">
            How Groupites works
          </button>
        )}
      </section>

      <section className="mt-12">
        <h2 className="text-h3 text-ink">How it works</h2>
        <ol className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="rounded-2xl border border-line bg-surface p-6">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-soft text-primary">
                <Icon {...ICON} />
              </span>
              <p className="mt-4 text-xs text-muted">Step {i + 1}</p>
              <h3 className="text-ink">{title}</h3>
              <p className="mt-1 text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-12">
        <h2 className="text-h3 text-ink">Cards to explore</h2>
        <p className="mt-1 text-muted">
          {FEED_CATEGORIES.length} cards, from {FEED_CATEGORIES[0].name} to{' '}
          {FEED_CATEGORIES[FEED_CATEGORIES.length - 1].name}.
        </p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {FEED_CATEGORIES.map(({ name, icon: Icon }) => (
            <li
              key={name}
              className="flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-sm text-ink ring-1 ring-line"
            >
              <Icon {...ICON} size={16} className="text-primary" />
              {name}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

// Logged in: only the map of open posts near you, filling the screen
// (phones: the space under the top bar; wider screens: the whole height beside the side menu)
function Dashboard({ onOpenCards, onOpenPost, onEditProfile, onDraftPost, onUnauthorized }) {
  return (
    <div className="h-[calc(100dvh-7.5rem)] sm:h-dvh">
      <Suspense fallback={<Loading label="Loading the map…" />}>
        <LivingMap onOpenPost={onOpenPost} onOpenCards={onOpenCards} onEditProfile={onEditProfile} onDraftPost={onDraftPost} onUnauthorized={onUnauthorized} />
      </Suspense>
    </div>
  );
}

// The main page: a landing page when logged out, a personal home page when logged in
export default function Home({ isLoggedIn, onSignUp, onLogin, onAbout, ...dashboardProps }) {
  if (isLoggedIn) return <Dashboard {...dashboardProps} />;
  return (
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <Landing onSignUp={onSignUp} onLogin={onLogin} onAbout={onAbout} />
      </div>
    </div>
  );
}
