import { Check, Lock } from 'lucide-react';
import { ICON } from './icons';

const STEPS = [
  { key: 'profile', label: 'Set up your profile' },
  { key: 'interests', label: 'Add skills & interests' },
  { key: 'cards', label: 'Explore cards & post' },
];

// Progress bar for new members: profile, then skills & interests, then the rest of the app.
// `setup` is { profile, interests, next } from GET /api/users/me.
export default function SetupSteps({ setup }) {
  const doneOf = { profile: setup.profile, interests: setup.interests, cards: false };
  const stepNumber = setup.next === 'profile' ? 1 : 2;

  return (
    <div className="border-b border-line bg-surface px-4 py-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl">
        <p className="text-sm font-medium text-ink">
          Step {stepNumber} of 2:{' '}
          {setup.next === 'profile'
            ? 'fill in your profile and press Save.'
            : 'add at least one skill or interest.'}{' '}
          <span className="font-normal text-muted">Cards, Find and Messages open after that.</span>
        </p>
        <ol className="mt-3 flex flex-wrap gap-2">
          {STEPS.map((step, i) => {
            const done = doneOf[step.key];
            const current = step.key === setup.next;
            return (
              <li
                key={step.key}
                aria-current={current ? 'step' : undefined}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                  current
                    ? 'bg-primary text-on-primary'
                    : done
                      ? 'bg-soft text-on-soft'
                      : 'bg-page text-muted ring-1 ring-line'
                }`}
              >
                {done ? (
                  <Check {...ICON} size={14} />
                ) : step.key === 'cards' ? (
                  <Lock {...ICON} size={14} />
                ) : (
                  <span>{i + 1}.</span>
                )}
                {step.label}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
