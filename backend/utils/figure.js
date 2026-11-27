// Stick figure characters. The allowed options live in shared/figure.json (the frontend draws
// them in components/StickFigure.jsx). A figure is { color, body, eyes, arms, hat }, one id each.
const options = require('../../shared/figure.json');
const ai = require('./ai');

const PARTS = ['color', 'body', 'eyes', 'arms', 'hat'];
const ALLOWED = {
  color: options.colors.map((c) => c.id),
  body: options.body.map((o) => o.id),
  eyes: options.eyes.map((o) => o.id),
  arms: options.arms.map((o) => o.id),
  hat: options.hat.map((o) => o.id),
};
const DESCRIBE_MAX = 200;

const pick = (list) => list[Math.floor(Math.random() * list.length)];

// "Surprise me": a random combination
const randomFigure = () => Object.fromEntries(PARTS.map((p) => [p, pick(ALLOWED[p])]));

// -> { figure } with exactly the five parts, or { error } naming the first bad part.
// Extra keys are ignored; nothing outside the allowed lists gets through.
function validateFigure(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Send a character' };
  const figure = {};
  for (const part of PARTS) {
    const value = typeof input[part] === 'string' ? input[part].trim().toLowerCase() : input[part];
    if (!ALLOWED[part].includes(value)) return { error: `Pick a ${part} from: ${ALLOWED[part].join(', ')}` };
    figure[part] = value;
  }
  return { figure };
}

const prompt = (text) => `You map a short description of a cartoon stick figure onto fixed options.
Allowed values (use ONLY these exact ids):
- color: ${ALLOWED.color.join(', ')} (${options.colors.map((c) => `${c.id}=${c.label}`).join(', ')}; pick the closest color)
- body: short, tall, round
- eyes: dots, happy, sleepy, none
- arms: one, two, many ("many" = lots of arms)
- hat: none, cap, beanie, tophat
If the description doesn't say something, choose any allowed value. Never invent new values.
Answer with JSON only: {"figure":{"color":"...","body":"...","eyes":"...","arms":"...","hat":"..."}}

Description: """${text}"""`;

// "Describe it": the AI turns words into the allowed options only.
// -> { figure, source: 'ai' } or, when the AI fails or answers anything not allowed,
//    { figure: random, source: 'random', reason }
async function describeFigure(text) {
  const clean = String(text || '').trim().slice(0, DESCRIBE_MAX);
  if (!clean) return { figure: randomFigure(), source: 'random', reason: 'No description' };
  try {
    const { data } = await ai.askJSON(prompt(clean), { expectKey: 'figure' });
    const checked = validateFigure(data?.figure);
    if (checked.error) return { figure: randomFigure(), source: 'random', reason: `AI answer not allowed: ${checked.error}` };
    return { figure: checked.figure, source: 'ai' };
  } catch (err) {
    return { figure: randomFigure(), source: 'random', reason: err.message };
  }
}

// Users from before characters existed get a random one (runs once at start-up; cheap when none are missing)
async function giveMissingFigures(User) {
  const randomOf = (list) => ({ $arrayElemAt: [list, { $floor: { $multiply: [{ $rand: {} }, list.length] } }] });
  const res = await User.updateMany({ 'figure.color': { $exists: false } }, [
    { $set: { figure: Object.fromEntries(PARTS.map((p) => [p, randomOf(ALLOWED[p])])) } },
  ], { updatePipeline: true });
  return res.modifiedCount;
}

module.exports = { PARTS, ALLOWED, DESCRIBE_MAX, randomFigure, validateFigure, describeFigure, giveMissingFigures };
