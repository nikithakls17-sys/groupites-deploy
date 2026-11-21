import { useEffect, useState } from 'react';
import axios from 'axios';
import { authHeaders } from '../utils/auth';
import VerifiedBadge from './VerifiedBadge';

// Student verification: enter the 6-digit code sent to your university email.
// Used on its own page right after sign-up and in Settings.
// codeSent: true when a code was just emailed (sign-up), so the box shows straight away.
export default function VerifyEmail({ codeSent = false, onVerified, onUnauthorized }) {
  const [info, setInfo] = useState(null); // { verified, canVerify, university, email }
  const [loadError, setLoadError] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(codeSent);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    axios
      .get('/api/users/me', { headers: authHeaders() })
      .then((res) => {
        if (!ignore) setInfo({ ...res.data.verification, email: res.data.email, university: res.data.verification?.university || res.data.university });
      })
      .catch((err) => {
        if (ignore) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setLoadError('Could not load your verification status.');
      });
    return () => {
      ignore = true;
    };
  }, [onUnauthorized]);

  const sendCode = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await axios.post('/api/auth/verify/send', {}, { headers: authHeaders() });
      setSent(true);
      setMessage(`${res.data.message} It can take a minute. Check your spam folder too.`);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || 'Could not send a code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setError('Enter the 6-digit code from the email.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await axios.post('/api/auth/verify', { code: code.trim() }, { headers: authHeaders() });
      setInfo((i) => ({ ...i, verified: true, canVerify: false, university: res.data.university }));
      setMessage(res.data.message);
      onVerified?.(res.data);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || 'Could not check the code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (loadError) return <p className="text-sm text-danger">{loadError}</p>;
  if (!info) return <p className="text-sm text-muted">Loading…</p>;

  if (info.verified) {
    return (
      <div className="rounded-2xl bg-surface p-5 ring-1 ring-line">
        <VerifiedBadge verified />
        <p className="mt-2 text-sm text-ink">
          You're verified as a student at <span className="font-medium">{info.university}</span>. You can create posts,
          and people see the badge on your profile and posts.
        </p>
        {message && <p className="mt-2 text-sm text-primary">{message}</p>}
      </div>
    );
  }

  if (!info.canVerify) {
    return (
      <div className="rounded-2xl bg-surface p-5 ring-1 ring-line">
        <p className="text-sm text-ink">
          Your email ({info.email}) isn't from a university we know, so it can't be verified. You can browse, message and
          join posts, but only verified students can create posts.
        </p>
        <p className="mt-2 text-xs text-muted">Sign up with your university email to become a verified student.</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-surface p-5 ring-1 ring-line">
      <p className="text-sm text-ink">
        Confirm you're a student at <span className="font-medium">{info.university}</span>. We'll email a 6-digit code to{' '}
        <span className="font-medium">{info.email}</span>. Verified students can create posts and get a badge.
      </p>
      {sent ? (
        <form onSubmit={verify} className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="verify-code" className="block text-sm font-medium text-ink">
              6-digit code
            </label>
            <input
              id="verify-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              className="mt-1 block w-36 rounded-lg border border-line bg-surface px-3 py-2 text-center text-lg tracking-widest text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-primary px-4 py-2 font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
          >
            {busy ? 'Checking…' : 'Verify'}
          </button>
          <button type="button" onClick={sendCode} disabled={busy} className="px-2 py-2 text-sm text-link hover:underline disabled:opacity-50">
            Send a new code
          </button>
        </form>
      ) : (
        <button
          type="button"
          onClick={sendCode}
          disabled={busy}
          className="mt-4 rounded-lg bg-primary px-4 py-2 font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
        >
          {busy ? 'Sending…' : 'Email me a code'}
        </button>
      )}
      {message && <p className="mt-3 text-sm text-primary">{message}</p>}
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
    </div>
  );
}
