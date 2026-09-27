// TODO (whoever wires up auth): build the real login form + auth
// request here. Once login actually succeeds, call the `onLoginSuccess`
// prop passed in below — that's the hook that flips the app into the
// logged-in state, sends the user straight to their profile, and
// reveals the "Profile" link in SideNav.jsx (it's hidden while logged
// out). See App.jsx's `renderPage()`, case 'profile', which renders
// <ProfilePage /> from src/components/ProfilePage.jsx.
export default function Login({ onLoginSuccess }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4 dark:bg-gray-950">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm ring-1 ring-gray-200 dark:bg-gray-900 dark:ring-gray-800">
        <h1 className="text-xl font-semibold text-gray-900 dark:text-gray-100">Log in</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Login form goes here.
        </p>
        <button
          type="button"
          onClick={onLoginSuccess}
          className="mt-6 w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Log in (placeholder — replace with real auth)
        </button>
      </div>
    </div>
  );
}
