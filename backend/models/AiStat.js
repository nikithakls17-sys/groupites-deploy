const mongoose = require('mongoose');

// AI usage per day (utils/ai.js), for the Admin page's AI status card. Kept in the database so the
// count survives Render's free server sleeping and restarting.
const aiStatSchema = new mongoose.Schema(
  {
    day: { type: String, required: true, unique: true }, // "2026-11-30" (UTC)
    calls: { type: Number, default: 0 }, // questions asked (each may try Gemma and the backup)
    ok: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    rateLimited: { type: Number, default: 0 }, // a model answered 429 (too many requests)
    timeouts: { type: Number, default: 0 },
    fallbacks: { type: Number, default: 0 }, // a feature used its keyword / simple fallback instead
    byModel: { type: Map, of: Number, default: {} }, // answers per model
    fallbackBy: { type: Map, of: Number, default: {} }, // fallbacks per feature
    lastError: { type: String, default: '' },
    lastErrorAt: { type: Date, default: null },
    lastOkAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AiStat', aiStatSchema);
