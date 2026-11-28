import './Logo.css';

// The Groupites logo, "The lineup": three stick friends side by side and a dotted gold figure
// at the end of the row: there's a spot for you. The figures bounce like the ones on the map,
// the first one waves and the open spot gently pulses (all off with prefers-reduced-motion).
//   <Logo />                   mark + "Groupites"
//   <Logo onColor />           on a coloured bar (the menu): figures on a cream badge, name in the text colour
//   <LogoMark size={48} />     the figures only
//   <LogoIcon size={32} />     the chunky square icon (favicon style), for small sizes

export function LogoMark({ size = 48, still = false, className = '' }) {
  return (
    <svg
      className={`gp-mark ${still ? '' : 'gp-alive'} ${className}`}
      width={size * 1.5}
      height={size}
      viewBox="0 0 120 80"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g className="gp-fig gp-f1" stroke="var(--logo-1)" strokeWidth="4.4">
        <circle cx="22" cy="22" r="7.5" fill="var(--logo-1)" />
        <path d="M22 30 L22 52 M22 52 L14 72 M22 52 L30 72 M22 36 L13 47" />
        <path className="gp-wave" d="M22 36 L32 25" />
      </g>
      <g className="gp-fig gp-f2" stroke="var(--logo-2)" strokeWidth="4.4">
        <circle cx="46" cy="30" r="7.5" fill="var(--logo-2)" />
        <path d="M46 38 L46 56 M46 56 L39 72 M46 56 L53 72 M46 43 L37 53 M46 43 L55 53" />
      </g>
      <g className="gp-fig gp-f3" stroke="var(--logo-3)" strokeWidth="4.4">
        <circle cx="70" cy="18" r="7.5" fill="var(--logo-3)" />
        <path d="M70 26 L70 50 M70 50 L62 72 M70 50 L78 72 M70 33 L61 45 M70 33 L82 40" />
      </g>
      <g className="gp-spot" stroke="var(--logo-gold)">
        <circle cx="98" cy="24" r="7.5" strokeWidth="2.6" strokeDasharray="3 3.2" />
        <path strokeWidth="3" strokeDasharray="3.2 3.6" d="M98 32 L98 52 M98 52 L90 72 M98 52 L106 72 M98 38 L89 48 M98 38 L107 48" />
      </g>
    </svg>
  );
}

export function LogoIcon({ size = 32, className = '' }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#6b2717" />
      <g fill="none" strokeLinecap="round" transform="translate(5 4) scale(.85)">
        <circle cx="16" cy="17" r="7" fill="#ff8577" />
        <path d="M16 26 L16 42 M16 42 L10 56 M16 42 L22 56" stroke="#ff8577" strokeWidth="6" />
        <circle cx="32" cy="22" r="7" fill="#8cc4f2" />
        <path d="M32 31 L32 45 M32 45 L26 57 M32 45 L38 57" stroke="#8cc4f2" strokeWidth="6" />
        <circle cx="49" cy="17" r="6.2" stroke="#cc9e4c" strokeWidth="3.4" strokeDasharray="3.4 3" />
        <path d="M49 26 L49 42 M49 42 L43 56 M49 42 L55 56" stroke="#cc9e4c" strokeWidth="4" strokeDasharray="3.6 3.6" />
      </g>
    </svg>
  );
}

// stacked: the figures above the name (the narrow side menu)
export default function Logo({ size = 40, onColor = false, still = false, stacked = false, wordSize, className = '' }) {
  return (
    <span
      className={`gp-logo ${onColor ? 'gp-on-color' : ''} inline-flex ${stacked ? 'flex-col items-start gap-1' : 'items-center gap-2'} ${className}`}
      aria-label="Groupites"
      role="img"
    >
      {onColor ? (
        <span className="gp-chip">
          <LogoMark size={size} still={still} />
        </span>
      ) : (
        <LogoMark size={size} still={still} />
      )}
      <span className="gp-word" style={{ fontSize: wordSize || size * 0.62 }} aria-hidden="true">
        Groupites
      </span>
    </span>
  );
}
