import options from '../../../shared/figure.json';

// A user's stick figure character, drawn from the options in shared/figure.json only:
// { color, body, eyes, arms, hat }. Nothing else can be drawn.
const DEFAULT_FIGURE = { color: 'honey', body: 'short', eyes: 'happy', arms: 'two', hat: 'none' };
const HAT_INK = '#3a2a20';

const colorHex = (id) => (options.colors.find((c) => c.id === id) || options.colors[1]).hex;

// Where the head, shoulders, hips and feet sit for each body shape (viewBox 64 x 80)
const BODIES = {
  tall: { head: 18, shoulder: 33, hip: 52, foot: 75, armX: 32, manyArms: 10 },
  short: { head: 30, shoulder: 43, hip: 56, foot: 73, armX: 32, manyArms: 6 },
  round: { head: 22, shoulder: 40, hip: 58, foot: 75, armX: 32, manyArms: 8 },
};

// A wiggly arm from (x, y) at `deg` (0 = straight out, positive = down), on the left or right side
function wigglyArm(x, y, deg, side, len = 15) {
  const a = (deg * Math.PI) / 180;
  const dx = Math.cos(a) * len * side;
  const dy = Math.sin(a) * len;
  const nx = -Math.sin(a) * 3 * side; // sideways, for the wiggle
  const ny = Math.cos(a) * 3;
  const p = (t, w) => `${(x + dx * t + nx * w).toFixed(1)} ${(y + dy * t + ny * w).toFixed(1)}`;
  return `M${x} ${y} Q${p(0.25, 1)} ${p(0.5, 0)} T${p(1, 0)}`;
}

function Arms({ kind, b, round }) {
  const sx = round ? 12 : 0; // round bodies: arms start at the sides of the belly
  const y = b.shoulder;
  if (kind === 'many') {
    return Array.from({ length: b.manyArms }, (_, i) => {
      const side = i % 2 ? 1 : -1;
      const level = Math.floor(i / 2);
      return <path key={i} d={wigglyArm(b.armX + side * sx, y + level * 2, -40 + level * 22, side)} />;
    });
  }
  const left = <path d={`M${b.armX - sx} ${y} L${b.armX - sx - 13} ${y + 12}`} />;
  if (kind === 'one') return <path d={`M${b.armX + sx} ${y} L${b.armX + sx + 12} ${y - 11}`} />; // one waving arm
  return (
    <>
      {left}
      <path d={`M${b.armX + sx} ${y} L${b.armX + sx + 13} ${y + 12}`} />
    </>
  );
}

function Eyes({ kind, cy }) {
  const y = cy - 1;
  const props = { stroke: '#fff', strokeWidth: 1.6, fill: 'none', strokeLinecap: 'round' };
  if (kind === 'dots') {
    return (
      <>
        <circle cx="29" cy={y} r="1.5" fill="#fff" />
        <circle cx="35" cy={y} r="1.5" fill="#fff" />
      </>
    );
  }
  if (kind === 'happy') {
    return (
      <>
        <path d={`M27.2 ${y + 0.8} q1.8 -2.6 3.6 0`} {...props} />
        <path d={`M33.2 ${y + 0.8} q1.8 -2.6 3.6 0`} {...props} />
      </>
    );
  }
  if (kind === 'sleepy') {
    return (
      <>
        <path d={`M27.4 ${y} h3.4`} {...props} />
        <path d={`M33.2 ${y} h3.4`} {...props} />
      </>
    );
  }
  return null; // "none"
}

function Hat({ kind, top, color }) {
  if (kind === 'cap') {
    return (
      <g fill={HAT_INK}>
        <path d={`M24.5 ${top + 3} a7.5 6.5 0 0 1 15 0 z`} />
        <rect x="31" y={top + 1.8} width="14" height="2.6" rx="1.3" />
      </g>
    );
  }
  if (kind === 'beanie') {
    return (
      <g>
        <path d={`M23.5 ${top + 4} a8.5 8 0 0 1 17 0 z`} fill={HAT_INK} />
        <rect x="23" y={top + 2.5} width="18" height="3.2" rx="1.5" fill={color} stroke={HAT_INK} strokeWidth="1" />
        <circle cx="32" cy={top - 4.5} r="2.6" fill={color} stroke={HAT_INK} strokeWidth="1" />
      </g>
    );
  }
  if (kind === 'tophat') {
    return (
      <g fill={HAT_INK}>
        <rect x="21" y={top + 1} width="22" height="3" rx="1.5" />
        <rect x="25" y={top - 12} width="14" height="14" rx="1" />
        <rect x="25" y={top - 2} width="14" height="2.4" fill={color} />
      </g>
    );
  }
  return null;
}

export default function StickFigure({ figure, size = 48, title, className = '' }) {
  const f = { ...DEFAULT_FIGURE, ...(figure || {}) };
  const b = BODIES[f.body] || BODIES.short;
  const color = colorHex(f.color);
  const round = f.body === 'round';
  const headR = 8;
  return (
    <svg
      viewBox="0 0 64 80"
      width={(size * 64) / 80}
      height={size}
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : 'true'}
      data-figure={`${f.color}-${f.body}-${f.eyes}-${f.arms}-${f.hat}`}
    >
      <g stroke={color} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
        {round ? (
          <ellipse cx="32" cy={(b.shoulder + b.hip) / 2 + 2} rx="12" ry="11" fill={color} fillOpacity="0.25" />
        ) : (
          <path d={`M32 ${b.head + headR} L32 ${b.hip}`} />
        )}
        {round && <path d={`M32 ${b.head + headR} L32 ${b.shoulder - 6}`} />}
        <path d={`M32 ${b.hip} L24 ${b.foot} M32 ${b.hip} L40 ${b.foot}`} />
        <Arms kind={f.arms} b={b} round={round} />
        <circle cx="32" cy={b.head} r={headR} fill={color} />
      </g>
      <Eyes kind={f.eyes} cy={b.head} />
      <Hat kind={f.hat} top={b.head - headR} color={color} />
    </svg>
  );
}
