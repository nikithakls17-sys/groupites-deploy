import VerifyEmail from '../components/VerifyEmail';

// Shown right after signing up with a university email: enter the code, or do it later in Settings
export default function Verify({ onContinue, onUnauthorized }) {
  return (
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-xl">
        <h1 className="text-ink">Check your email</h1>
        <p className="mt-1 text-muted">We sent a 6-digit code to your university email.</p>
        <div className="mt-6">
          <VerifyEmail codeSent onUnauthorized={onUnauthorized} />
        </div>
        <button
          type="button"
          onClick={onContinue}
          className="mt-6 rounded-lg px-4 py-2 font-medium text-link ring-1 ring-line hover:bg-soft"
        >
          Continue to your profile
        </button>
        <p className="mt-2 text-xs text-muted">You can also verify later under Settings.</p>
      </div>
    </div>
  );
}
