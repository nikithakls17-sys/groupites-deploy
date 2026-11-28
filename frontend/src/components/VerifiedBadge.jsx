import { BadgeCheck } from 'lucide-react';
import { ICON } from './icons';

// "Verified student": the person confirmed a code sent to their university email.
// compact: just the icon (with the words for screen readers and on hover), for tight rows.
// showUnverified: also say "Not verified" when they aren't, where it helps safety (posts, profiles).
export default function VerifiedBadge({ verified, compact = false, showUnverified = false, className = '' }) {
  if (!verified) {
    if (!showUnverified) return null;
    return (
      <span className={`inline-flex items-center rounded-full px-2 py-0.5 ${compact ? 'text-[10px] leading-tight' : 'text-xs'} text-muted ring-1 ring-line ${className}`}>
        Not verified
      </span>
    );
  }
  if (compact) {
    return (
      <span title="Verified student" className={`inline-flex items-center text-primary ${className}`}>
        <BadgeCheck {...ICON} size={16} />
        <span className="sr-only">Verified student</span>
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-soft px-2 py-0.5 text-xs font-medium text-on-soft ${className}`}>
      <BadgeCheck {...ICON} size={14} className="text-primary" />
      Verified student
    </span>
  );
}
