// Round profile picture, or the first letter of the name when there isn't one
export default function Avatar({ src, name, className = 'h-20 w-20 text-3xl' }) {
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
