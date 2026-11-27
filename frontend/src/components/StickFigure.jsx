import options from '../../../shared/figure.json';
import './StickFigure.css';

// A user's stick figure character, drawn from the options in shared/figure.json only:
// { color, body, hair, eyes, arms (gesture), hat, accessory, accColor, aid }. Nothing else can be drawn.
// Every option is for anyone; aid covers accessibility (wheelchair, canes, crutches, hearing aid,
// prosthetic leg).
const DEFAULT_FIGURE = {
  color: 'tangerine',
  body: 'short',
  hair: 'none',
  eyes: 'happy',
  arms: 'relaxed',
  hat: 'none',
  accessory: 'none',
  accColor: 'blue',
  aid: 'none',
};
const INK = '#2a2230';
const METAL = '#6b7280';

const colorHex = (id) => (options.colors.find((c) => c.id === (options.oldColors?.[id] || id)) || options.colors[1]).hex;

// Where the head, shoulders, hips and feet sit for each body shape (viewBox 64 x 80)
const BODIES = {
  tall: { head: 18, shoulder: 33, hip: 52, foot: 75, manyArms: 10 },
  short: { head: 30, shoulder: 43, hip: 56, foot: 73, manyArms: 6 },
  round: { head: 22, shoulder: 40, hip: 58, foot: 75, manyArms: 8 },
};
const X = 32; // the figure's middle

// A wiggly arm from (x, y) at `deg` (0 = straight out, positive = down), on the left or right side
function wigglyArm(x, y, deg, side, len = 15) {
  const a = (deg * Math.PI) / 180;
  const dx = Math.cos(a) * len * side;
  const dy = Math.sin(a) * len;
  const nx = -Math.sin(a) * 3 * side;
  const ny = Math.cos(a) * 3;
  const p = (t, w) => `${(x + dx * t + nx * w).toFixed(1)} ${(y + dy * t + ny * w).toFixed(1)}`;
  return `M${x} ${y} Q${p(0.25, 1)} ${p(0.5, 0)} T${p(1, 0)}`;
}

// One arm for a gesture. side: -1 left, 1 right. sx: how far out the shoulder is (round bodies).
function arm(gesture, side, y, sx, hip) {
  const x = X + side * sx;
  switch (gesture) {
    case 'wave':
      return side === 1 ? (
        <g className="fig-wave">
          <path d={`M${x} ${y} L${x + 11} ${y - 11}`} />
          <path d={`M${x + 11} ${y - 11} l2 -3 M${x + 11} ${y - 11} l3.4 -1`} strokeWidth="2" />
        </g>
      ) : (
        <path d={`M${x} ${y} L${x - 13} ${y + 12}`} />
      );
    case 'cheer':
      return <path className="fig-cheer" d={`M${x} ${y} L${x + side * 11} ${y - 12}`} />;
    case 'hips':
      return <path d={`M${x} ${y} L${x + side * 10} ${y + 7} L${x + side * 4} ${hip - 3}`} />;
    case 'point':
      return side === 1 ? (
        <path d={`M${x} ${y} L${x + 16} ${y - 1} M${x + 16} ${y - 1} l3.5 -0.6`} />
      ) : (
        <path d={`M${x} ${y} L${x - 13} ${y + 12}`} />
      );
    default: // relaxed
      return <path d={`M${x} ${y} L${x + side * 13} ${y + 12}`} />;
  }
}

function Arms({ f, b, round }) {
  const sx = round ? 12 : 0; // round bodies: arms start at the sides of the belly
  const y = b.shoulder;
  if (f.arms === 'many') {
    return Array.from({ length: b.manyArms }, (_, i) => {
      const side = i % 2 ? 1 : -1;
      const level = Math.floor(i / 2);
      return <path key={i} d={wigglyArm(X + side * sx, y + level * 2, -40 + level * 22, side)} />;
    });
  }
  // A cane or crutches need hands: the right hand (and for crutches, both) hold them
  const holdsRight = ['cane', 'whitecane', 'crutches'].includes(f.aid);
  const holdsLeft = f.aid === 'crutches';
  const holding = (side) => <path d={`M${X + side * sx} ${y} L${X + side * (sx + 11)} ${y + 12}`} />;
  return (
    <>
      {holdsLeft ? holding(-1) : arm(f.arms, -1, y, sx, b.hip)}
      {holdsRight ? holding(1) : arm(f.arms, 1, y, sx, b.hip)}
    </>
  );
}

function Legs({ f, b, color }) {
  if (f.aid === 'wheelchair') {
    // Sitting: thighs forward, shins down
    return <path d={`M${X} ${b.hip} L${X + 10} ${b.hip} L${X + 12} ${b.hip + 11}`} />;
  }
  if (f.aid === 'prosthetic') {
    const knee = { x: X + 4, y: (b.hip + b.foot) / 2 };
    return (
      <>
        <path d={`M${X} ${b.hip} L${X - 8} ${b.foot}`} />
        <path d={`M${X} ${b.hip} L${knee.x} ${knee.y}`} />
        <g stroke={METAL} strokeWidth="2.2">
          <path d={`M${knee.x} ${knee.y} L${X + 8} ${b.foot - 1}`} />
          <path d={`M${X + 6} ${b.foot} h5`} strokeWidth="2.6" />
        </g>
        <circle cx={knee.x} cy={knee.y} r="2" fill={METAL} stroke={color} strokeWidth="1" />
      </>
    );
  }
  return <path d={`M${X} ${b.hip} L${X - 8} ${b.foot} M${X} ${b.hip} L${X + 8} ${b.foot}`} />;
}

// Wheelchair (behind the person), canes and crutches (in front)
function AidBehind({ f, b, acc }) {
  if (f.aid !== 'wheelchair') return null;
  const h = b.hip;
  return (
    <g fill="none" strokeLinecap="round">
      <circle cx={X - 1} cy={h + 5} r="11" stroke={METAL} strokeWidth="2.4" />
      <circle cx={X - 1} cy={h + 5} r="1.6" fill={METAL} />
      <path d={`M${X - 8} ${h - 13} L${X - 8} ${h + 1} L${X + 10} ${h + 1}`} stroke={acc} strokeWidth="2.6" />
      <path d={`M${X + 10} ${h + 1} L${X + 13} ${h + 14}`} stroke={METAL} strokeWidth="1.6" />
      <circle cx={X + 13} cy={h + 15} r="1.8" stroke={METAL} strokeWidth="1.4" />
    </g>
  );
}

function AidFront({ f, b, acc, sx }) {
  const y = b.shoulder;
  const handR = { x: X + sx + 11, y: y + 12 };
  if (f.aid === 'cane') {
    return <path d={`M${handR.x - 3} ${handR.y - 1} Q${handR.x} ${handR.y - 4} ${handR.x + 1} ${handR.y} L${handR.x + 2} ${b.foot}`} stroke={acc} strokeWidth="2.2" fill="none" />;
  }
  if (f.aid === 'whitecane') {
    const d = `M${handR.x} ${handR.y - 1} L${handR.x + 6} ${b.foot}`;
    return (
      <g fill="none" strokeLinecap="round">
        <path d={d} stroke={INK} strokeWidth="3" />
        <path d={d} stroke="#fff" strokeWidth="1.6" />
        <path d={`M${handR.x + 5} ${b.foot - 5} L${handR.x + 6} ${b.foot}`} stroke="#e11d48" strokeWidth="1.8" />
      </g>
    );
  }
  if (f.aid === 'crutches') {
    return (
      <g stroke={acc} strokeWidth="2" fill="none">
        {[-1, 1].map((s) => (
          <g key={s}>
            <path d={`M${X + s * (sx + 9)} ${y + 2} L${X + s * (sx + 13)} ${b.foot}`} />
            <path d={`M${X + s * (sx + 7)} ${y + 2} h${s * 5}`} />
            <path d={`M${X + s * (sx + 9.5)} ${y + 12} h${s * 3}`} />
          </g>
        ))}
      </g>
    );
  }
  return null;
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

// Hair sits on the head (under any hat). Every style is for anyone.
function Hair({ kind, cy, hidden }) {
  const top = cy - 8;
  const ink = { fill: INK, stroke: INK, strokeLinecap: 'round', strokeLinejoin: 'round' };
  if (kind === 'short') {
    if (hidden) return null;
    return <path d={`M24.2 ${cy - 2} Q25 ${top - 2.5} 29 ${top + 0.5} Q32 ${top - 3} 35 ${top + 0.5} Q39 ${top - 2.5} 39.8 ${cy - 2} Q32 ${top + 2.5} 24.2 ${cy - 2} Z`} {...ink} strokeWidth="1" />;
  }
  if (kind === 'long') {
    return (
      <g {...ink} strokeWidth="1">
        {!hidden && <path d={`M23.6 ${cy} A8.6 8.6 0 0 1 40.4 ${cy} Q32 ${top + 1.5} 23.6 ${cy} Z`} />}
        <path d={`M24 ${cy - 2} Q21.5 ${cy + 6} 23 ${cy + 13} L26.5 ${cy + 12} Q25 ${cy + 5} 25.8 ${cy} Z`} />
        <path d={`M40 ${cy - 2} Q42.5 ${cy + 6} 41 ${cy + 13} L37.5 ${cy + 12} Q39 ${cy + 5} 38.2 ${cy} Z`} />
      </g>
    );
  }
  if (kind === 'curly') {
    if (hidden) return null;
    return (
      <g fill={INK}>
        {[[25, cy - 4], [27.5, top + 0.5], [32, top - 1], [36.5, top + 0.5], [39, cy - 4], [23.5, cy + 0.5], [40.5, cy + 0.5]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="3" />
        ))}
      </g>
    );
  }
  if (kind === 'buns') {
    return (
      <g fill={INK}>
        {!hidden && <path d={`M24 ${cy - 1} A8 8 0 0 1 40 ${cy - 1} Q32 ${top + 2} 24 ${cy - 1} Z`} />}
        <circle cx="24.5" cy={top + 1} r="3.6" />
        <circle cx="39.5" cy={top + 1} r="3.6" />
      </g>
    );
  }
  return null;
}

// Glasses, sunglasses, scarf and headphones, in the accessory colour (the backpack is drawn behind)
function Accessory({ kind, cy, acc }) {
  const y = cy - 1;
  if (kind === 'glasses') {
    return (
      <g stroke={acc} strokeWidth="1.3" fill="none">
        <circle cx="28.6" cy={y} r="2.7" />
        <circle cx="35.4" cy={y} r="2.7" />
        <path d={`M31.3 ${y} h1.4`} />
      </g>
    );
  }
  if (kind === 'sunglasses') {
    return (
      <g stroke={acc} strokeWidth="1.2">
        <rect x="25.4" y={y - 2.3} width="5.6" height="4.2" rx="1.6" fill={INK} />
        <rect x="33" y={y - 2.3} width="5.6" height="4.2" rx="1.6" fill={INK} />
        <path d={`M31 ${y - 1} h2`} fill="none" />
      </g>
    );
  }
  if (kind === 'scarf') {
    const n = cy + 8.5;
    return (
      <g fill={acc} stroke={INK} strokeWidth="0.8">
        <rect x="26.5" y={n - 1.2} width="11" height="3.6" rx="1.6" />
        <path d={`M34 ${n + 2} l1.5 7 l3 -0.6 l-1.5 -6.8 z`} />
      </g>
    );
  }
  if (kind === 'headphones') {
    return (
      <g>
        <path d={`M23.8 ${cy + 1} A8.4 8.4 0 0 1 40.2 ${cy + 1}`} stroke={acc} strokeWidth="2.2" fill="none" />
        <rect x="21.3" y={cy - 2} width="4" height="6.2" rx="1.6" fill={acc} stroke={INK} strokeWidth="0.8" />
        <rect x="38.7" y={cy - 2} width="4" height="6.2" rx="1.6" fill={acc} stroke={INK} strokeWidth="0.8" />
      </g>
    );
  }
  return null;
}

function Backpack({ b, acc, round }) {
  const x = round ? 16 : 21;
  return <rect x={x} y={b.shoulder - 2} width="8" height="14" rx="2.5" fill={acc} stroke={INK} strokeWidth="0.9" />;
}

// Hats are in the accessory colour
function Hat({ kind, top, acc }) {
  if (kind === 'cap') {
    return (
      <g fill={acc} stroke={INK} strokeWidth="0.8">
        <path d={`M24.5 ${top + 3} a7.5 6.5 0 0 1 15 0 z`} />
        <rect x="31" y={top + 1.8} width="14" height="2.6" rx="1.3" />
      </g>
    );
  }
  if (kind === 'beanie') {
    return (
      <g stroke={INK} strokeWidth="0.8">
        <path d={`M23.5 ${top + 4} a8.5 8 0 0 1 17 0 z`} fill={acc} />
        <rect x="23" y={top + 2.5} width="18" height="3.2" rx="1.5" fill="#fff" />
        <circle cx="32" cy={top - 4.5} r="2.6" fill={acc} />
      </g>
    );
  }
  if (kind === 'tophat') {
    return (
      <g fill={INK}>
        <rect x="21" y={top + 1} width="22" height="3" rx="1.5" />
        <rect x="25" y={top - 12} width="14" height="14" rx="1" />
        <rect x="25" y={top - 2} width="14" height="2.6" fill={acc} />
      </g>
    );
  }
  return null;
}

export default function StickFigure({ figure, size = 48, title, className = '' }) {
  const f = { ...DEFAULT_FIGURE, ...(figure || {}) };
  if (options.oldArms?.[f.arms]) f.arms = options.oldArms[f.arms];
  const b = BODIES[f.body] || BODIES.short;
  const color = colorHex(f.color);
  const acc = colorHex(f.accColor);
  const round = f.body === 'round';
  const sx = round ? 12 : 0;
  const headR = 8;
  // Sitting in a wheelchair: move everything down so the wheels touch the ground
  const dy = f.aid === 'wheelchair' ? 76 - (b.hip + 16) : 0;
  return (
    <svg
      viewBox="0 0 64 80"
      width={(size * 64) / 80}
      height={size}
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : 'true'}
      data-figure={['color', 'body', 'hair', 'eyes', 'arms', 'hat', 'accessory', 'accColor', 'aid'].map((k) => f[k]).join('-')}
    >
      <g transform={dy ? `translate(0 ${dy})` : undefined}>
        {f.accessory === 'backpack' && <Backpack b={b} acc={acc} round={round} />}
        <AidBehind f={f} b={b} acc={acc} />
        <g stroke={color} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          {round ? (
            <ellipse cx={X} cy={(b.shoulder + b.hip) / 2 + 2} rx="12" ry="11" fill={color} fillOpacity="0.25" />
          ) : (
            <path d={`M${X} ${b.head + headR} L${X} ${b.hip}`} />
          )}
          {round && <path d={`M${X} ${b.head + headR} L${X} ${b.shoulder - 6}`} />}
          <Legs f={f} b={b} color={color} />
          <Arms f={f} b={b} round={round} />
          <circle cx={X} cy={b.head} r={headR} fill={color} />
        </g>
        <AidFront f={f} b={b} acc={acc} sx={sx} />
        <Hair kind={f.hair} cy={b.head} hidden={f.hat !== 'none'} />
        <Eyes kind={f.accessory === 'sunglasses' ? 'none' : f.eyes} cy={b.head} />
        <Accessory kind={f.accessory} cy={b.head} acc={acc} />
        {f.aid === 'hearing' && (
          <path d={`M40.6 ${b.head - 1.5} q2.6 0.6 1.4 3.8 l-1.6 -0.2`} stroke={acc} strokeWidth="1.8" fill="none" strokeLinecap="round" />
        )}
        <Hat kind={f.hat} top={b.head - headR} acc={acc} />
      </g>
    </svg>
  );
}
