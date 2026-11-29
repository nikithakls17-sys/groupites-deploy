import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { AlertTriangle, BrainCircuit, CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { ICON } from './icons';
import { authHeaders } from '../utils/auth';

// Admin page > AI status: does the Gemini / Gemma key work right now (one tiny test call), which
// model answers, and how the AI was used today: calls, rate limits, timeouts and keyword fallbacks.
export default function AdminAiStatus({ onUnauthorized }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setBusy(true);
    axios
      .get('/api/admin/ai-status', { headers: authHeaders() })
      .then((res) => {
        setData(res.data);
        setError('');
      })
      .catch((err) => (err.response?.status === 401 ? onUnauthorized?.() : setError('Could not check the AI.')))
      .finally(() => setBusy(false));
  }, [onUnauthorized]);
  useEffect(load, [load]);

  const t = data?.today;
  const works = data?.test?.ok;
  const Stat = ({ label, value, warn }) => (
    <div className={`rounded-xl p-3 ring-1 ${warn ? 'bg-danger-soft ring-danger/30' : 'bg-page ring-line'}`}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`mt-0.5 text-xl font-bold ${warn ? 'text-danger' : 'text-ink'}`}>{value}</dd>
    </div>
  );

  return (
    <section aria-labelledby="admin-ai" className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="admin-ai" className="flex items-center gap-2 text-h3 text-ink">
          <BrainCircuit {...ICON} />
          AI status
        </h2>
        <button type="button" onClick={load} disabled={busy} className="flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft disabled:opacity-50">
          <RefreshCw {...ICON} size={15} className={busy ? 'animate-spin motion-reduce:animate-none' : ''} />
          {busy ? 'Checking…' : 'Check again'}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      {data && (
        <div className="mt-3 rounded-2xl bg-surface p-4 ring-1 ring-line sm:p-5">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
            {!data.configured ? (
              <>
                <XCircle {...ICON} className="text-danger" />
                No AI key set: moderation uses the word list and tagging uses keywords.
              </>
            ) : works ? (
              <>
                <CheckCircle2 {...ICON} className="text-primary" />
                The AI key works ({data.test.model}, answered in {(data.test.ms / 1000).toFixed(1)} s)
              </>
            ) : (
              <>
                <XCircle {...ICON} className="text-danger" />
                The AI didn’t answer the test: {data.test?.error || 'no reply'}
              </>
            )}
          </p>
          {data.configured && (
            <p className="mt-1 text-sm text-muted">
              Main model {data.primary}
              {data.backup ? `, backup ${data.backup}` : ''} ({data.provider === 'gemini' ? 'Google Gemini API' : 'DigitalOcean'})
            </p>
          )}

          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="AI calls today" value={t.calls} />
            <Stat label="Answered" value={t.ok} />
            <Stat label="Rate limited (429)" value={t.rateLimited} warn={t.rateLimited > 0} />
            <Stat label="Fell back to keywords" value={t.fallbacks} warn={t.fallbacks > 0} />
          </dl>
          {(t.timeouts > 0 || t.failed > 0) && (
            <p className="mt-3 flex items-start gap-2 text-sm text-ink">
              <AlertTriangle {...ICON} size={16} className="mt-0.5 shrink-0 text-danger" />
              {t.failed} failed today ({t.timeouts} too slow). Last error: {t.lastError || '—'}
            </p>
          )}
          {Object.keys(t.byModel).length > 0 && (
            <p className="mt-3 text-sm text-muted">Answers by model: {Object.entries(t.byModel).map(([m, n]) => `${m.replace(/_/g, '.')} ${n}`).join(' · ')}</p>
          )}
          {Object.keys(t.fallbackBy).length > 0 && (
            <p className="mt-1 text-sm text-muted">Fallbacks: {Object.entries(t.fallbackBy).map(([f, n]) => `${f} ${n}`).join(' · ')}</p>
          )}
          <p className="mt-3 text-xs text-muted">
            Last 7 days: {data.week.map((d) => `${d.day.slice(5)} ${d.calls}${d.rateLimited ? ` (${d.rateLimited}×429)` : ''}`).join(' · ')}
          </p>
        </div>
      )}
    </section>
  );
}
