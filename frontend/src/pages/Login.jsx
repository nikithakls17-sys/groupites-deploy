import { useState } from 'react';
import { useForm } from 'react-hook-form';
import axios from 'axios';
import Logo from '../components/Logo';

const inputClass =
  'mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary';

// On success, hands the JWT to `onLoginSuccess` — App.jsx stores it and
// flips the app into the logged-in state (see handleLoginSuccess there).
export default function Login({ onLoginSuccess, onShowSignUp }) {
  const [serverError, setServerError] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: { email: '', password: '' } });

  const onSubmit = async (data) => {
    setServerError('');
    try {
      const res = await axios.post('/api/auth/login', data);
      onLoginSuccess(res.data.token);
    } catch (err) {
      setServerError(err.response?.data?.message || 'Could not log in. Please try again.');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-page px-4">
      <div className="w-full max-w-sm rounded-2xl bg-surface p-8 shadow-sm ring-1 ring-line">
        <Logo size={64} className="mb-6" />
        <h1 className="text-ink">Log in</h1>
        <p className="mt-1 text-base text-muted">
          Welcome back to Groupites.
        </p>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-4">
          {serverError && (
            <div
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              {serverError}
            </div>
          )}

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-ink">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              className={inputClass}
              {...register('email', { required: 'Email is required' })}
            />
            {errors.email && <p className="mt-1 text-sm text-danger">{errors.email.message}</p>}
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-ink">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              className={inputClass}
              {...register('password', { required: 'Password is required' })}
            />
            {errors.password && (
              <p className="mt-1 text-sm text-danger">{errors.password.message}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
          >
            {isSubmitting ? 'Logging in…' : 'Log in'}
          </button>
        </form>

        <p className="mt-6 text-center text-base text-muted">
          Don&apos;t have an account?{' '}
          <button
            type="button"
            onClick={onShowSignUp}
            className="font-medium text-link hover:text-link-hover"
          >
            Create one
          </button>
        </p>
      </div>
    </div>
  );
}
