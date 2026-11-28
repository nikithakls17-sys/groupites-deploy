import { useEffect, useState } from 'react';
import axios from 'axios';
import { Mail } from 'lucide-react';
import { authHeaders } from '../utils/auth';
import { ICON } from './icons';
import VerifiedBadge from './VerifiedBadge';
import EmailSuggestion from './EmailSuggestion';
import { fetchEmailSuggestions } from '../utils/emailSuggestions';

const INPUT =
  'mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary';
const PRIMARY =
  'rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50';
const SECONDARY = 'rounded-lg px-4 py-2 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft disabled:opacity-50';

// Settings > University email (and the page right after sign-up).
// Shows whether you're a verified student and lets you verify:
//  - your sign-up email, when it's a university email, or
//  - a different university email (signed up with gmail, or a typo). The code goes there, and your
//    login email only changes to it once you enter the code.
// codeSent: a code was just emailed to the sign-up email (sign-up page), so the code box shows straight away.
export default function VerifyEmail({ codeSent = false, onVerified, onRemoved, onUnauthorized }) {
  const [info, setInfo] = useState(null); // { verified, canVerify, canVerifyOther, university, email }
  const [loadError, setLoadError] = useState('');
  const [sentTo, setSentTo] = useState(codeSent ? 'signup' : ''); // '' | 'signup' | the other email
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherEmail, setOtherEmail] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0); // bumped after removing the university email
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    let ignore = false;
    axios
      .get('/api/users/me', { headers: authHeaders() })
      .then((res) => {
        if (!ignore) setInfo({ ...res.data.verification, email: res.data.email });
      })
      .catch((err) => {
        if (ignore) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setLoadError('Could not load your verification status.');
      });
    return () => {
      ignore = true;
    };
  }, [onUnauthorized, reload]);

  // Remove university email: no longer verified (posts stay); it can be verified again later
  const removeUniversityEmail = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await axios.delete('/api/auth/verify', { headers: authHeaders() });
      setMessage(res.data.message);
      setConfirmRemove(false);
      setSentTo('');
      setCode('');
      setReload((n) => n + 1);
      onRemoved?.();
    } catch (err) {
      fail(err, 'Could not remove it. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const fail = (err, fallback) => {
    if (err.response?.status === 401) return onUnauthorized?.();
    setError(err.response?.data?.message || fallback);
    setSuggestions(err.response?.data?.suggestions || []);
  };

  const sendToSignupEmail = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await axios.post('/api/auth/verify/send', {}, { headers: authHeaders() });
      setSentTo('signup');
      setCode('');
      setMessage(`${res.data.message} It can take a minute. Check your spam folder too.`);
    } catch (err) {
      fail(err, 'Could not send a code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const sendToOtherEmail = async (e) => {
    e?.preventDefault();
    const email = otherEmail.trim().toLowerCase();
    if (!email) return setError('Enter your university email.');
    setBusy(true);
    setError('');
    setMessage('');
    setSuggestions([]);
    try {
      const res = await axios.post('/api/auth/verify/email', { email }, { headers: authHeaders() });
      setSentTo(res.data.email);
      setCode('');
      setMessage(`${res.data.message} It can take a minute. Check your spam folder too.`);
    } catch (err) {
      fail(err, 'Could not send a code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) return setError('Enter the 6-digit code from the email.');
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await axios.post('/api/auth/verify', { code: code.trim() }, { headers: authHeaders() });
      setInfo((i) => ({ ...i, verified: true, canVerify: false, canVerifyOther: false, university: res.data.university, email: res.data.email || i.email }));
      setSentTo('');
      setMessage(res.data.message);
      onVerified?.(res.data);
    } catch (err) {
      fail(err, 'Could not check the code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (loadError) return <p className="text-sm text-danger">{loadError}</p>;
  if (!info) return <p className="text-sm text-muted">Loading…</p>;

  const status = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{info.verified ? 'Verified email' : 'Account email'}</p>
        <p className="mt-0.5 flex items-center gap-2 break-all font-medium text-ink">
          <Mail {...ICON} size={16} className="shrink-0 text-muted" />
          {info.email}
        </p>
        {info.verified && <p className="mt-1 text-sm text-muted">{info.university}</p>}
      </div>
      <VerifiedBadge verified={info.verified} showUnverified />
    </div>
  );

  const codeForm = sentTo && (
    <form onSubmit={verify} className="mt-4 rounded-xl bg-soft p-4">
      <label htmlFor="verify-code" className="block text-sm font-medium text-on-soft">
        Enter the 6-digit code we sent to {sentTo === 'signup' ? info.email : sentTo}
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          id="verify-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          className="w-36 rounded-lg border border-line bg-surface px-3 py-2 text-center text-lg tracking-widest text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        />
        <button type="submit" disabled={busy} className={PRIMARY}>
          {busy ? 'Checking…' : 'Verify'}
        </button>
        <button type="button" onClick={sentTo === 'signup' ? sendToSignupEmail : sendToOtherEmail} disabled={busy} className="px-2 py-2 text-sm text-link hover:underline disabled:opacity-50">
          Send a new code
        </button>
      </div>
      {sentTo !== 'signup' && <p className="mt-2 text-xs text-on-soft">Your login email changes to {sentTo} once the code is entered.</p>}
    </form>
  );

  return (
    <div className="rounded-2xl bg-surface p-5 ring-1 ring-line">
      {status}

      {info.verified ? (
        <>
          <p className="mt-3 text-sm text-muted">You can create posts, and people see the Verified student badge on your profile and posts.</p>
          <div className="mt-4 border-t border-line pt-4">
            {!confirmRemove ? (
              <button type="button" onClick={() => setConfirmRemove(true)} className={`${SECONDARY} text-danger`}>
                Remove university email
              </button>
            ) : (
              <div role="alertdialog" aria-label="Remove university email?" className="rounded-xl bg-danger-soft p-4">
                <p className="font-medium text-ink">Remove your university email?</p>
                <p className="mt-1 text-sm text-ink">
                  You’ll lose the Verified student badge and your university’s events, and you can’t create posts until you verify again. Your posts stay.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={removeUniversityEmail} disabled={busy} className="rounded-lg bg-danger px-4 py-2 text-sm font-medium text-surface disabled:opacity-50">
                    {busy ? 'Removing…' : 'Yes, remove it'}
                  </button>
                  <button type="button" onClick={() => setConfirmRemove(false)} className={SECONDARY}>
                    Keep it
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="mt-3 text-sm text-muted">Verify a university email to create posts and get the Verified student badge.</p>

          {info.canVerify && !sentTo && (
            <button type="button" onClick={sendToSignupEmail} disabled={busy} className={`mt-4 ${PRIMARY}`}>
              {busy ? 'Sending…' : `Verify ${info.email}`}
            </button>
          )}

          {codeForm}

          {info.canVerifyOther && (
            <div className="mt-4 border-t border-line pt-4">
              {!otherOpen ? (
                <button type="button" onClick={() => setOtherOpen(true)} className={SECONDARY}>
                  Verify a different university email
                </button>
              ) : (
                <form onSubmit={sendToOtherEmail}>
                  <label htmlFor="other-email" className="block text-sm font-medium text-ink">
                    University email
                  </label>
                  <div className="flex flex-wrap items-start gap-2">
                    <input
                      id="other-email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@ucmo.edu"
                      value={otherEmail}
                      onChange={(e) => {
                        setOtherEmail(e.target.value);
                        setSuggestions([]);
                      }}
                      onBlur={async () => setSuggestions(await fetchEmailSuggestions(otherEmail.trim()))}
                      className={`${INPUT} max-w-sm flex-1`}
                    />
                    <button type="submit" disabled={busy} className={`mt-1 ${PRIMARY}`}>
                      {busy ? 'Sending…' : 'Send code'}
                    </button>
                  </div>
                  <EmailSuggestion
                    suggestions={suggestions}
                    onPick={(s) => {
                      setOtherEmail(s);
                      setSuggestions([]);
                      setError('');
                    }}
                  />
                  <p className="mt-2 text-xs text-muted">Your login email stays {info.email} until you enter the code.</p>
                </form>
              )}
            </div>
          )}
        </>
      )}

      {message && <p role="status" className="mt-3 text-sm text-primary">{message}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
    </div>
  );
}
