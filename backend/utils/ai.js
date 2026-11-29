// One place for AI calls (post moderation, skill/interest sorting).
//
// Google's Gemini API (GEMINI_API_KEY + GEMINI_BASE_URL): Gemma answers first. Gemma is accurate
// but slow (~6 s) and sometimes "busy", so a fast backup model (Gemini Flash Lite, ~0.6 s) is asked
// at the same time and used only when Gemma fails or isn't done within the time limit.
// Older setups with only the DigitalOcean settings (DO_*) still work through that API.
const DEFAULT_TIMEOUT_MS = 8000; // the AI gets 8 seconds; after that callers fall back
const GEMMA_MODEL = () => process.env.GEMINI_MODEL || 'gemma-4-26b-a4b-it';
const BACKUP_MODEL = () => process.env.GEMINI_BACKUP_MODEL || 'gemini-flash-lite-latest';

const geminiConfigured = () => Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_BASE_URL);
const doConfigured = () => Boolean(process.env.DO_MODEL_ACCESS_KEY && process.env.DO_MODEL);
const isConfigured = () => geminiConfigured() || doConfigured();

// The last {...} in a reply that has `key` in it (models may add words or ```json fences)
function pickJson(text, key) {
  const candidates = String(text || '').match(/\{[\s\S]*?\}/g) || [];
  for (let i = candidates.length - 1; i >= 0; i -= 1) {
    try {
      const parsed = JSON.parse(candidates[i]);
      if (key in parsed) return parsed;
    } catch {
      // not JSON, try the one before
    }
  }
  // A reply that is one big object with nested braces
  const start = String(text).indexOf('{');
  const end = String(text).lastIndexOf('}');
  if (start >= 0 && end > start) {
    const parsed = JSON.parse(String(text).slice(start, end + 1));
    if (key in parsed) return parsed;
  }
  throw new Error(`AI reply had no "${key}"`);
}

// --- Usage (models/AiStat.js), for the Admin page's AI status card. Never slows a call down. ---
const today = () => new Date().toISOString().slice(0, 10);
const safeKey = (s) => String(s || 'unknown').replace(/[.$]/g, '_');
function record(inc, set = {}) {
  try {
    const AiStat = require('../models/AiStat');
    AiStat.updateOne({ day: today() }, { $inc: inc, ...(Object.keys(set).length && { $set: set }) }, { upsert: true }).catch(() => {});
  } catch {
    /* no database: nothing to count */
  }
}
// A feature used its fallback (keywords, a simple rule) because the AI didn't answer
function noteFallback(feature) {
  record({ fallbacks: 1, [`fallbackBy.${safeKey(feature)}`]: 1 });
}

async function askGemini(model, prompt, signal, expectKey) {
  const base = process.env.GEMINI_BASE_URL.trim().replace(/\/+$/, '');
  const res = await fetch(`${base}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    // Gemma has no separate system prompt on this API, so the instructions are part of the prompt.
    // Room for Gemma to think before it writes the JSON.
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0, maxOutputTokens: 1500 } }),
    signal,
  });
  if (res.status === 429) record({ rateLimited: 1 });
  if (!res.ok) throw new Error(`${model} answered ${res.status}`);
  const data = await res.json();
  const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  return pickJson(text, expectKey);
}

async function askDigitalOcean(prompt, signal, expectKey) {
  const base = (process.env.DO_INFERENCE_BASE_URL || 'https://inference.do-ai.run/v1').replace(/\/+$/, '');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.DO_MODEL_ACCESS_KEY}` },
    body: JSON.stringify({ model: process.env.DO_MODEL, temperature: 0, max_tokens: 400, messages: [{ role: 'user', content: prompt }] }),
    signal,
  });
  if (res.status === 429) record({ rateLimited: 1 });
  if (!res.ok) throw new Error(`DigitalOcean AI answered ${res.status}`);
  const data = await res.json();
  return pickJson(data.choices?.[0]?.message?.content, expectKey);
}

// Asks for a JSON answer that contains `expectKey`. -> { data, model }
// Throws when no model answered properly within timeoutMs (callers then use their fallback).
// Every call is counted (models/AiStat.js) unless track is false (the Admin page's test call).
async function askJSON(prompt, { expectKey, timeoutMs = DEFAULT_TIMEOUT_MS, track = true } = {}) {
  if (!isConfigured()) throw new Error('AI is not set up');
  if (!track) return ask(prompt, { expectKey, timeoutMs });
  record({ calls: 1 });
  try {
    const answer = await ask(prompt, { expectKey, timeoutMs });
    record({ ok: 1, [`byModel.${safeKey(answer.model)}`]: 1 }, { lastOkAt: new Date() });
    return answer;
  } catch (err) {
    const msg = String(err.message || err);
    record({ failed: 1, ...(/longer than/.test(msg) && { timeouts: 1 }) }, { lastError: msg.slice(0, 300), lastErrorAt: new Date() });
    throw err;
  }
}

async function ask(prompt, { expectKey, timeoutMs }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`AI took longer than ${timeoutMs / 1000} s`)), timeoutMs);
  try {
    if (!geminiConfigured()) {
      return { data: await askDigitalOcean(prompt, controller.signal, expectKey), model: process.env.DO_MODEL };
    }
    const gemma = askGemini(GEMMA_MODEL(), prompt, controller.signal, expectKey).then((data) => ({ data, model: GEMMA_MODEL() }));
    const backup = askGemini(BACKUP_MODEL(), prompt, controller.signal, expectKey).then((data) => ({ data, model: BACKUP_MODEL() }));
    let backupError = null;
    backup.catch((e) => {
      backupError = e; // only looked at if Gemma fails
    });
    try {
      return await gemma; // Gemma's answer when it comes in time
    } catch (err) {
      if (controller.signal.aborted) {
        // Out of time: the backup may already have answered
        const early = await Promise.race([backup, Promise.resolve(null)]).catch(() => null);
        if (early) return early;
        const reason = controller.signal.reason?.message || err.message;
        throw new Error(`${reason} (backup: ${backupError?.message || 'no answer yet'})`);
      }
      return await backup; // Gemma failed or was busy: use the backup's answer
    }
  } finally {
    clearTimeout(timer);
    controller.abort(); // stop whichever call is still running
  }
}

const models = () => ({ provider: geminiConfigured() ? 'gemini' : doConfigured() ? 'digitalocean' : null, primary: geminiConfigured() ? GEMMA_MODEL() : process.env.DO_MODEL || '', backup: geminiConfigured() ? BACKUP_MODEL() : '' });

module.exports = { askJSON, isConfigured, pickJson, noteFallback, models, DEFAULT_TIMEOUT_MS };
