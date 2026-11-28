import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { ICON } from './icons';
import VerifiedBadge from './VerifiedBadge';

const TIPS = [
  'Meet in a public place, like a campus building, café or park.',
  'Tell a friend where you’re going and when you’ll be back.',
  'Keep chats in Groupites until you feel comfortable.',
  'If anything feels wrong, leave, and use Report or Block on their profile.',
];

// A one-line reminder on in-person posts. "Report or block" opens the author's profile, where the
// existing Report / Block buttons are (components/SafetyActions.jsx).
// authorVerified false: highlighted, and it says the poster hasn't verified a university email.
export function MeetSafelyReminder({ authorName, authorVerified = true, onOpenAuthor }) {
  const careful = authorVerified === false;
  return (
    <p
      data-highlight={careful ? 'unverified' : undefined}
      className={
        careful
          ? 'mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger ring-1 ring-danger'
          : 'mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-lg bg-soft px-3 py-2 text-xs text-on-soft'
      }
    >
      {careful ? <ShieldAlert {...ICON} size={16} /> : <ShieldCheck {...ICON} size={16} />}
      <span className="font-medium">{careful ? 'Not a verified student:' : 'Meet safely:'}</span>
      <span>{careful ? 'take extra care. Meet in a public place and tell a friend.' : 'pick a public place and tell a friend.'}</span>
      {onOpenAuthor && (
        <button type="button" onClick={onOpenAuthor} className="font-medium text-link hover:underline">
          Report or block {authorName || 'this person'}
        </button>
      )}
    </p>
  );
}

// Shown before someone joins an in-person post: a few safety tips, whether the poster is a
// verified student, and links to Report / Block. Joining only happens after "I understand".
export default function MeetSafelyNotice({ authorName, authorVerified, busy, onConfirm, onCancel, onOpenAuthor }) {
  return (
    <div role="dialog" aria-labelledby="meet-safely-title" className="mt-3 rounded-2xl bg-surface p-4 text-sm text-ink ring-2 ring-primary">
      <h3 id="meet-safely-title" className="flex items-center gap-2 font-semibold">
        <ShieldCheck {...ICON} size={18} />
        Before you meet up
      </h3>
      <p className="mt-2 flex flex-wrap items-center gap-2">
        <span>{authorName || 'The poster'} is</span>
        <VerifiedBadge verified={authorVerified} showUnverified />
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {TIPS.map((tip) => (
          <li key={tip}>{tip}</li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="rounded-lg bg-primary px-3 py-1.5 font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
        >
          I understand, I’m interested
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg px-3 py-1.5 font-medium text-ink ring-1 ring-line hover:bg-soft">
          Cancel
        </button>
        {onOpenAuthor && (
          <button type="button" onClick={onOpenAuthor} className="px-1 text-xs font-medium text-link hover:underline">
            View profile · Report or block
          </button>
        )}
      </div>
    </div>
  );
}
