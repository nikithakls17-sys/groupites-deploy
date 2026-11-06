import { useState } from 'react';
import axios from 'axios';
import { Ban, Flag } from 'lucide-react';
import { authHeaders } from '../utils/auth';
import { ICON } from './icons';

// Same values as REASONS in backend/models/Report.js
const REPORT_REASONS = [
  { value: 'spam', label: 'Spam or scam' },
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'inappropriate', label: 'Inappropriate content' },
  { value: 'fake', label: 'Fake profile' },
  { value: 'other', label: 'Something else' },
];
const MAX_DETAILS = 1000;

const QUIET_BUTTON =
  'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-muted hover:bg-soft hover:text-ink disabled:opacity-50';

// Block / Unblock and Report for another user's profile.
// Block asks first; Report opens a short form. No browser pop-ups.
export default function SafetyActions({ userId, name, blocked, onBlockedChange, onUnauthorized }) {
  const [panel, setPanel] = useState(null); // 'block' | 'report' | null
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const who = name || 'this person';

  const open = (next) => {
    setPanel(next);
    setError('');
    setNotice('');
  };

  const run = async (request, onDone) => {
    setBusy(true);
    setError('');
    try {
      const res = await request();
      onDone(res);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const toggleBlock = () =>
    run(
      () =>
        blocked
          ? axios.delete(`/api/blocks/${userId}`, { headers: authHeaders() })
          : axios.post(`/api/blocks/${userId}`, null, { headers: authHeaders() }),
      () => {
        setPanel(null);
        setNotice(blocked ? `You unblocked ${who}.` : `You blocked ${who}.`);
        onBlockedChange(!blocked);
      }
    );

  const sendReport = (e) => {
    e.preventDefault();
    if (!reason) return setError('Choose a reason.');
    run(
      () => axios.post(`/api/reports/${userId}`, { reason, details }, { headers: authHeaders() }),
      (res) => {
        setPanel(null);
        setReason('');
        setDetails('');
        setNotice(res.data.message);
      }
    );
  };

  return (
    <div className="mt-6 border-t border-line pt-4">
      <div className="flex flex-wrap gap-1">
        {blocked ? (
          <button type="button" onClick={toggleBlock} disabled={busy} className={QUIET_BUTTON}>
            <Ban {...ICON} size={18} />
            Unblock
          </button>
        ) : (
          <button type="button" onClick={() => open('block')} disabled={busy} className={QUIET_BUTTON}>
            <Ban {...ICON} size={18} />
            Block
          </button>
        )}
        <button type="button" onClick={() => open('report')} disabled={busy} className={QUIET_BUTTON}>
          <Flag {...ICON} size={18} />
          Report
        </button>
      </div>

      {panel === 'block' && (
        <div className="mt-3 rounded-xl bg-soft p-4">
          <p className="text-sm text-ink">
            Block {who}? You won’t be able to message each other, and you won’t see each other in feeds or
            search. You can unblock them later in Settings.
          </p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => setPanel(null)} disabled={busy} className={QUIET_BUTTON}>
              Cancel
            </button>
            <button
              type="button"
              onClick={toggleBlock}
              disabled={busy}
              className="rounded-lg bg-danger-soft px-3 py-1.5 text-sm font-medium text-danger ring-1 ring-danger hover:opacity-90 disabled:opacity-50"
            >
              Block
            </button>
          </div>
        </div>
      )}

      {panel === 'report' && (
        <form onSubmit={sendReport} className="mt-3 rounded-xl bg-soft p-4">
          <fieldset>
            <legend className="text-sm font-medium text-ink">Why are you reporting {who}?</legend>
            <div className="mt-2 space-y-1.5">
              {REPORT_REASONS.map((r) => (
                <label key={r.value} className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="radio"
                    name="report-reason"
                    value={r.value}
                    checked={reason === r.value}
                    onChange={() => setReason(r.value)}
                    className="accent-primary"
                  />
                  {r.label}
                </label>
              ))}
            </div>
          </fieldset>
          <label htmlFor="report-details" className="mt-3 block text-sm font-medium text-ink">
            Anything else? <span className="font-normal text-muted">(optional)</span>
          </label>
          <textarea
            id="report-details"
            value={details}
            onChange={(e) => setDetails(e.target.value.slice(0, MAX_DETAILS))}
            rows={3}
            className="mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => setPanel(null)} disabled={busy} className={QUIET_BUTTON}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
            >
              Send report
            </button>
          </div>
        </form>
      )}

      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      {notice && <p className="mt-2 text-sm text-muted">{notice}</p>}
    </div>
  );
}
