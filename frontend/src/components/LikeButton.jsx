import { Heart } from 'lucide-react';
import { ICON } from './icons';

// liked: true/false, or null while my likes are still loading (button disabled)
export default function LikeButton({ liked, onClick, disabled = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={liked === null || disabled}
      aria-pressed={Boolean(liked)}
      className={
        liked
          ? 'flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50'
          : 'flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-ink hover:bg-soft disabled:opacity-50'
      }
    >
      <Heart {...ICON} fill={liked ? 'currentColor' : 'none'} />
      {liked ? 'Liked' : 'Like'}
    </button>
  );
}
