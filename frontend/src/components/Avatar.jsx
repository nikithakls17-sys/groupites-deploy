import StickFigure from './StickFigure';

// A person's picture in a circle: their stick figure when we have it (posts, chats, lists),
// otherwise their profile picture, otherwise the first letter of the name
export default function Avatar({ src, name, figure, className = 'h-20 w-20 text-3xl' }) {
  if (figure) {
    return (
      <div className={`flex shrink-0 items-end justify-center overflow-hidden rounded-full bg-soft ${className}`} aria-hidden="true">
        <StickFigure figure={figure} size={64} className="h-[92%] w-auto" />
      </div>
    );
  }
  if (src) {
    return <img src={src} alt="" className={`shrink-0 rounded-full object-cover ${className}`} />;
  }
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full bg-soft font-semibold text-on-soft ${className}`}
      aria-hidden="true"
    >
      {(name || '?').charAt(0).toUpperCase()}
    </div>
  );
}
