// TODO (whoever wires up auth): build the real sign-up form + account
// creation request here. Once account creation succeeds, call
// `onSignUpSuccess` (prop passed in below) to send the user on to
// Login — or, if you'd rather log them straight in after signing up,
// have App.jsx pass this page an `onLoginSuccess`-style callback
// instead so it can jump straight to the profile page (see the note
// in Login.jsx for how that works).
export default function SignUp({ onSignUpSuccess }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4 dark:bg-gray-950">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm ring-1 ring-gray-200 dark:bg-gray-900 dark:ring-gray-800">
        <h1 className="text-xl font-semibold text-gray-900 dark:text-gray-100">Sign up</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Sign-up form goes here.
        </p>
        <button
          type="button"
          onClick={onSignUpSuccess}
          className="mt-6 w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Create account (placeholder — replace with real signup)
        </button>
      </div>
    </div>
  );
}
