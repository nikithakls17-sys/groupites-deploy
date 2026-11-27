// Stick figure characters. The allowed options live in shared/figure.json (the frontend draws
// them in components/StickFigure.jsx). A figure is one id for each part in PARTS.
// Every option is gender neutral: there is no "boy" or "girl" figure, only shapes and colours.
// Accessibility (wheelchair, canes, crutches, hearing aid, prosthetic leg) is only ever chosen by
// the person: random figures and Surprise me never add one, and the AI only adds one when asked.
const options = require('../../shared/figure.json');
const ai = require('./ai');

const PARTS = ['color', 'body', 'hair', 'eyes', 'arms', 'hat', 'accessory', 'accColor', 'aid'];
const ids = (list) => list.map((o) => o.id);
const ALLOWED = {
  color: ids(options.colors),
  body: ids(options.body),
  hair: ids(options.hair),
  eyes: ids(options.eyes),
  arms: ids(options.arms),
  hat: ids(options.hat),
  accessory: ids(options.accessory),
  accColor: ids(options.colors), // hats and accessories have their own colour
  aid: ids(options.aid),
};
const DESCRIBE_MAX = 200;

const pick = (list) => list[Math.floor(Math.random() * list.length)];

// "Surprise me": a random combination. Keeps `aid` as given (an accessibility choice is never random).
const randomFigure = (aid = 'none') => ({
  ...Object.fromEntries(PARTS.filter((p) => p !== 'aid').map((p) => [p, pick(ALLOWED[p])])),
  aid: ALLOWED.aid.includes(aid) ? aid : 'none',
});

// -> { figure } with exactly the parts in PARTS, or { error } naming the first bad part.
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
- color (body colour): ${ALLOWED.color.join(', ')} (${options.colors.map((c) => `${c.id}=${c.label}`).join(', ')}; pick the closest)
- body: short, tall, round
- hair: none, short, long, curly, buns
- eyes: dots, happy, sleepy, none
- arms (gesture): relaxed, wave, cheer (both arms up), hips (hands on hips), point, many (lots of arms)
- hat: none, cap, beanie, tophat
- accessory: none, glasses, sunglasses, scarf, headphones, backpack
- accColor (colour of the hat and accessory): same ids as color
- aid: none, wheelchair, cane, whitecane, crutches, hearing, prosthetic. Use "none" unless the description asks for one.
The figure is just a person: never assume a gender from words like "guy" or "girl".
If the description doesn't say something, choose any allowed value (but aid stays "none"). Never invent new values.
Answer with JSON only: {"figure":{"color":"...","body":"...","hair":"...","eyes":"...","arms":"...","hat":"...","accessory":"...","accColor":"...","aid":"..."}}

Description: """${text}"""`;

// "Describe it": the AI turns words into the allowed options only.
// -> { figure, source: 'ai' } or, when the AI fails or answers anything not allowed,
//    { figure: random, source: 'random', reason }
async function describeFigure(text) {
  const clean = String(text || '').trim().slice(0, DESCRIBE_MAX);
  if (!clean) return { figure: randomFigure(), source: 'random', reason: 'No description' };
  try {
    const { data } = await ai.askJSON(prompt(clean), { expectKey: 'figure' });
    const checked = validateFigure({ aid: 'none', ...(data?.figure || {}) });
    if (checked.error) return { figure: randomFigure(), source: 'random', reason: `AI answer not allowed: ${checked.error}` };
    return { figure: checked.figure, source: 'ai' };
  } catch (err) {
    return { figure: randomFigure(), source: 'random', reason: err.message };
  }
}

// Runs at start-up, cheap when there's nothing to do:
//  - users from before characters existed get a random figure
//  - parts added later (hair, accessory, its colour, aid) are filled in on older figures
//  - old earthy colours and old arm ids move to the ones that replaced them
async function giveMissingFigures(User) {
  const randomOf = (list) => ({ $arrayElemAt: [list, { $floor: { $multiply: [{ $rand: {} }, list.length] } }] });
  const pipeline = { updatePipeline: true };
  const added = await User.updateMany(
    { 'figure.color': { $exists: false } },
    [{ $set: { figure: { ...Object.fromEntries(PARTS.filter((p) => p !== 'aid').map((p) => [p, randomOf(ALLOWED[p])])), aid: 'none' } } }],
    pipeline
  );
  const later = { hair: randomOf(ALLOWED.hair), accessory: 'none', accColor: randomOf(ALLOWED.accColor), aid: 'none' };
  for (const [part, value] of Object.entries(later)) {
    await User.updateMany({ 'figure.color': { $exists: true }, [`figure.${part}`]: { $exists: false } }, [{ $set: { [`figure.${part}`]: value } }], pipeline);
  }
  for (const [part, renames] of [['color', options.oldColors], ['accColor', options.oldColors], ['arms', options.oldArms]]) {
    for (const [old, now] of Object.entries(renames || {})) {
      await User.updateMany({ [`figure.${part}`]: old }, { $set: { [`figure.${part}`]: now } });
    }
  }
  return added.modifiedCount;
}

module.exports = { PARTS, ALLOWED, DESCRIBE_MAX, randomFigure, validateFigure, describeFigure, giveMissingFigures };
