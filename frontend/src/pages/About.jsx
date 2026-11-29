import { useState } from 'react';
import { BadgeCheck, ChevronDown, Home, MessageCircle, Plus, Search, ShieldCheck, User } from 'lucide-react';
import Logo from '../components/Logo';
import { startTour } from '../components/Tour';
import StickFigure from '../components/StickFigure';
import { ICON } from '../components/icons';
import './About.css';

// About / How it works: open to everyone (logged in or not). Linked from Me, sign-up and the
// menu's footer. The four steps animate gently (still with reduced motion).
const STEPS = [
  {
    title: 'Make your character',
    text: 'A little stick figure that’s you: colours, hair, a hat, a wave, even a wheelchair or a cane. It shows on the map, your posts and chats.',
    figures: [{ color: 'sky', body: 'tall', hair: 'curly', eyes: 'happy', arms: 'wave', hat: 'none', accessory: 'glasses', accColor: 'coral', aid: 'none' }],
  },
  {
    title: 'Explore around you',
    text: 'The map shows what people near you want to do, who’s free right now and what’s on at your university. Or search by skill, place or name.',
    figures: [
      { color: 'green', body: 'short', hair: 'buns', eyes: 'dots', arms: 'point', hat: 'none', accessory: 'backpack', accColor: 'tangerine', aid: 'none' },
      { color: 'coral', body: 'round', hair: 'short', eyes: 'happy', arms: 'relaxed', hat: 'cap', accessory: 'none', accColor: 'blue', aid: 'none' },
    ],
  },
  {
    title: 'Join or post',
    text: 'Say you’re interested in a post and you’re in its group chat, or post your own: a study group, pickup basketball, a hackathon team that needs one more.',
    figures: [
      { color: 'blue', body: 'tall', hair: 'long', eyes: 'happy', arms: 'cheer', hat: 'none', accessory: 'headphones', accColor: 'pink', aid: 'none' },
      { color: 'pink', body: 'short', hair: 'none', eyes: 'happy', arms: 'wave', hat: 'beanie', accessory: 'none', accColor: 'teal', aid: 'wheelchair' },
      { color: 'teal', body: 'round', hair: 'curly', eyes: 'dots', arms: 'cheer', hat: 'none', accessory: 'scarf', accColor: 'coral', aid: 'none' },
    ],
  },
  {
    title: 'Meet safely',
    text: 'Look for the Verified student badge, meet somewhere public, tell a friend where you’ll be, and keep chats in Groupites until you’re comfortable.',
    figures: [
      { color: 'tangerine', body: 'tall', hair: 'short', eyes: 'happy', arms: 'wave', hat: 'none', accessory: 'sunglasses', accColor: 'ink', aid: 'none' },
      { color: 'green', body: 'short', hair: 'long', eyes: 'happy', arms: 'wave', hat: 'none', accessory: 'none', accColor: 'sky', aid: 'cane' },
    ],
  },
];

const TABS = [
  { icon: Home, name: 'Home', text: 'The live map: posts, people free right now and campus events near you.' },
  { icon: Search, name: 'Find', text: 'Search people and posts, browse the cards, and see what’s on at your university (and go together).' },
  { icon: Plus, name: 'Post', text: 'Ask for people: what, when, where, online or in person, and how many you need.' },
  { icon: MessageCircle, name: 'Chats', text: 'Group chats for posts you’re part of, and messages with your connections.' },
  { icon: User, name: 'Me', text: 'Your profile, skills, notifications, character, posts, connections and settings.' },
];

const SAFETY = [
  'Verified students have confirmed a university email. Unverified people show a “Not a verified student” label in chats.',
  'Meet in public places for the first time, and tell someone where you’re going.',
  'Your exact location is never shown: posts sit a few hundred metres away from where you are.',
  'Block or report anyone who makes you uncomfortable (on their profile). Blocked people can’t message you or see you.',
  'Example accounts (marked “Example”) are there to show how things look. You can’t message them.',
];

const FAQ = [
  ['Is it free?', 'Yes. Groupites is a student project and costs nothing.'],
  ['Why verify my university email?', 'Only verified students can post, and verification shows others you’re a real student. It also unlocks your university’s events.'],
  ['Who can message me?', 'Your connections and people in the same post’s group chat. Strangers can’t message you out of the blue.'],
  ['Why does it sometimes take a while to open?', 'Our free server goes to sleep when nobody is using it. The first visit wakes it up, which can take up to a minute.'],
  ['How do I give feedback?', 'Use the Feedback button (right edge on a computer, top corner on a phone) or Me › Send feedback. We read everything.'],
];

export default function About({ isLoggedIn, onSignUp, onStart }) {
  const [open, setOpen] = useState(0);
  return (
    <div className="min-h-screen bg-page px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-col items-center text-center">
          <Logo size={72} />
          <p className="mt-4 max-w-xl text-lg text-ink">
            Find people nearby or online to build, play, learn and make things with, and save a spot for whoever joins next.
          </p>
          <button type="button" onClick={isLoggedIn ? onStart : onSignUp} className="mt-5 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary hover:bg-primary-hover">
            {isLoggedIn ? 'Open the map' : 'Sign up, it’s free'}
          </button>
          {isLoggedIn && (
            <button type="button" onClick={startTour} className="mt-3 text-sm font-medium text-link hover:underline">
              Replay the tour
            </button>
          )}
        </div>

        <section aria-labelledby="how" className="mt-14">
          <h2 id="how" className="text-h3 text-ink">
            How it works
          </h2>
          <ol className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="about-step flex flex-col rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-line" style={{ '--d': `${i * 140}ms` }}>
                <div className="flex h-28 items-end justify-center gap-1 rounded-xl bg-soft" aria-hidden="true">
                  {step.figures.map((f, j) => (
                    <span key={j} className="about-fig" style={{ '--j': `${j * 300}ms` }}>
                      <StickFigure figure={f} size={j === 0 && step.figures.length === 1 ? 92 : 70} />
                    </span>
                  ))}
                </div>
                <p className="mt-4 text-sm font-semibold text-primary">Step {i + 1}</p>
                <h3 className="text-base font-semibold text-ink">{step.title}</h3>
                <p className="mt-1 text-sm text-muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="tabs" className="mt-14">
          <h2 id="tabs" className="text-h3 text-ink">
            The five tabs
          </h2>
          <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {TABS.map(({ icon: Icon, name, text }) => (
              <li key={name} className="flex gap-3 rounded-2xl bg-surface p-4 ring-1 ring-line">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-soft text-primary">
                  <Icon {...ICON} size={20} />
                </span>
                <span>
                  <span className="block font-semibold text-ink">{name}</span>
                  <span className="block text-sm text-muted">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="safety" className="mt-14 rounded-2xl bg-surface p-5 ring-1 ring-line sm:p-6">
          <h2 id="safety" className="flex items-center gap-2 text-h3 text-ink">
            <ShieldCheck {...ICON} className="text-primary" />
            Verification and safety
          </h2>
          <ul className="mt-4 space-y-3">
            {SAFETY.map((t) => (
              <li key={t} className="flex gap-2 text-sm text-ink">
                <BadgeCheck {...ICON} size={18} className="mt-0.5 shrink-0 text-primary" />
                {t}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="faq" className="mt-14">
          <h2 id="faq" className="text-h3 text-ink">
            Questions
          </h2>
          <div className="mt-4 divide-y divide-line rounded-2xl bg-surface ring-1 ring-line">
            {FAQ.map(([q, a], i) => (
              <div key={q}>
                <button
                  type="button"
                  aria-expanded={open === i}
                  onClick={() => setOpen(open === i ? -1 : i)}
                  className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left font-medium text-ink"
                >
                  {q}
                  <ChevronDown {...ICON} size={18} className={`shrink-0 transition-transform ${open === i ? 'rotate-180' : ''}`} />
                </button>
                {open === i && <p className="px-4 pb-4 text-sm text-muted">{a}</p>}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
