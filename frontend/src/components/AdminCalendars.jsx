import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { CalendarDays, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { ICON } from './icons';
import { authHeaders } from '../utils/auth';

// Admin page > University calendars: add or remove event feed addresses (iCal or RSS) for any
// university, and import them now with Refresh (they also import once a day by themselves).
export default function AdminCalendars({ onUnauthorized }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ domain: '', url: '', type: 'ical' });

  const fail = useCallback(
    (err, fallback) => {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || fallback);
    },
    [onUnauthorized]
  );

  const load = useCallback(() => {
    axios
      .get('/api/admin/calendars', { headers: authHeaders() })
      .then((res) => setList(res.data))
      .catch((err) => fail(err, 'Could not load the calendars.'));
  }, [fail]);

  useEffect(load, [load]);

  const add = async (e) => {
    e.preventDefault();
    setError('');
    setNote('');
    try {
      await axios.post('/api/admin/calendars/feeds', form, { headers: authHeaders() });
      setForm({ domain: '', url: '', type: 'ical' });
      setNote('Feed added. Press Refresh to import it now.');
      load();
    } catch (err) {
      fail(err, 'Could not add the feed.');
    }
  };

  const remove = async (domain, feedId) => {
    setError('');
    try {
      await axios.delete(`/api/admin/calendars/${encodeURIComponent(domain)}/feeds/${feedId}`, { headers: authHeaders() });
      load();
    } catch (err) {
      fail(err, 'Could not remove the feed.');
    }
  };

  const refresh = async () => {
    setBusy(true);
    setError('');
    setNote('');
    try {
      const res = await axios.post('/api/admin/calendars/refresh', {}, { headers: authHeaders() });
      const r = res.data.results;
      setNote(r.length ? r.map((x) => (x.ok ? `${x.domain}: ${x.upcoming} upcoming (${x.added} new, ${x.updated} changed, ${x.removed} removed)` : `${x.domain}: failed (${x.error})`)).join(' · ') : 'No feeds to import.');
      load();
    } catch (err) {
      fail(err, 'Could not refresh.');
    } finally {
      setBusy(false);
    }
  };

  const input = 'rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary';

  return (
    <section aria-labelledby="admin-calendars" className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="admin-calendars" className="flex items-center gap-2 text-h3 text-ink">
          <CalendarDays {...ICON} />
          University calendars
        </h2>
        <button type="button" onClick={refresh} disabled={busy} className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50">
          <RefreshCw {...ICON} size={16} className={busy ? 'animate-spin' : ''} />
          {busy ? 'Importing…' : 'Refresh'}
        </button>
      </div>
      <p className="mt-1 text-sm text-muted">Public event feeds (iCal or RSS). Upcoming events for the next 30 days are imported once a day; only students verified at that university see them.</p>
      {note && (
        <p role="status" className="mt-2 text-sm text-primary">
          {note}
        </p>
      )}
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}

      <ul className="mt-4 space-y-3">
        {(list || []).map((u) => (
          <li key={u.id} className="rounded-2xl bg-surface p-4 ring-1 ring-line">
            <p className="font-medium text-ink">
              {u.name} <span className="text-sm text-muted">({u.domain}) · {u.upcoming} upcoming events</span>
            </p>
            <ul className="mt-2 space-y-2">
              {u.feeds.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="rounded bg-soft px-1.5 py-0.5 text-xs font-semibold uppercase text-on-soft">{f.type}</span>
                  <span className="min-w-0 flex-1 break-all text-ink">{f.url}</span>
                  <span className={`text-xs ${f.lastError ? 'text-danger' : 'text-muted'}`}>
                    {f.lastError ? `Last import failed: ${f.lastError}` : f.lastImportedAt ? `${f.lastCount} upcoming · ${new Date(f.lastImportedAt).toLocaleString()}` : 'Not imported yet'}
                  </span>
                  <button type="button" onClick={() => remove(u.domain, f.id)} aria-label={`Remove feed ${f.url}`} className="flex h-9 w-9 shrink-0 items-center justify-center rounded text-danger hover:bg-soft">
                    <Trash2 {...ICON} size={16} />
                  </button>
                </li>
              ))}
              {u.feeds.length === 0 && <li className="text-sm text-muted">No feeds.</li>}
            </ul>
          </li>
        ))}
      </ul>

      <form onSubmit={add} className="mt-4 flex flex-wrap items-end gap-2 rounded-2xl bg-surface p-4 ring-1 ring-line" aria-label="Add a calendar feed">
        <label className="flex flex-col text-xs font-medium text-muted">
          University email domain
          <input value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} placeholder="ucmo.edu" className={`${input} mt-1 w-36`} />
        </label>
        <label className="flex min-w-[14rem] flex-1 flex-col text-xs font-medium text-muted">
          Feed address
          <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…/calendar.ics" className={`${input} mt-1`} />
        </label>
        <label className="flex flex-col text-xs font-medium text-muted">
          Type
          <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className={`${input} mt-1`}>
            <option value="ical">iCal</option>
            <option value="rss">RSS</option>
          </select>
        </label>
        <button type="submit" className="flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover">
          <Plus {...ICON} size={16} />
          Add feed
        </button>
      </form>
    </section>
  );
}
