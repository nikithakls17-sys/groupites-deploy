import { useState } from 'react';
import { useForm } from 'react-hook-form';
import axios from 'axios';
import Logo from '../components/Logo';
import { PASSWORD_RULE, passwordRules } from '../utils/password';
import { fetchEmailSuggestions } from '../utils/emailSuggestions';
import EmailSuggestion from '../components/EmailSuggestion';

const inputClass =
  'mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary';

// Signup logs the user straight in: the API returns a JWT, which is handed
// to `onSignUpSuccess` (App.jsx wires this to the same handler as Login).
export default function SignUp({ onSignUpSuccess, onShowLogin, onShowAbout }) {
  const [serverError, setServerError] = useState('');
  // "Did you mean ...@ucmo.edu?" when the email's domain looks like a typo of a university's
  const [suggestions, setSuggestions] = useState([]);
  const [checkedEmail, setCheckedEmail] = useState(''); // already checked: the next Sign up goes ahead
  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: { name: '', email: '', password: '', confirmPassword: '' } });

  const checkEmail = async (email) => {
    const found = await fetchEmailSuggestions(email.trim());
    setSuggestions(found);
    setCheckedEmail(email.trim().toLowerCase());
    return found;
  };

  const onSubmit = async ({ name, email, password }) => {
    setServerError('');
    // A likely typo (umco.edu vs ucmo.edu): show the suggestion once before creating the account
    if (checkedEmail !== email.trim().toLowerCase() && (await checkEmail(email)).length > 0) return;
    try {
      const res = await axios.post('/api/auth/signup', { name, email, password });
      onSignUpSuccess(res.data.token, res.data.verification);
    } catch (err) {
      setServerError(
        err.response?.data?.message || 'Could not create your account. Please try again.'
      );
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-page px-4">
      <div className="w-full max-w-sm rounded-2xl bg-surface p-8 shadow-sm ring-1 ring-line">
        <Logo size={64} className="mb-6" />
        <h1 className="text-ink">Sign up</h1>
        <p className="mt-1 text-base text-muted">
          Create your Groupites account.{' '}
          {onShowAbout && (
            <button type="button" onClick={onShowAbout} className="font-medium text-link hover:text-link-hover">
              How it works
            </button>
          )}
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
            <label htmlFor="name" className="block text-sm font-medium text-ink">
              Name
            </label>
            <input
              id="name"
              type="text"
              autoComplete="name"
              className={inputClass}
              {...register('name', { required: 'Name is required' })}
            />
            {errors.name && <p className="mt-1 text-sm text-danger">{errors.name.message}</p>}
          </div>

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-ink">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              className={inputClass}
              {...register('email', {
                required: 'Email is required',
                pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email address' },
                onChange: () => setSuggestions([]),
                onBlur: (e) => e.target.value.trim() && checkEmail(e.target.value),
              })}
            />
            {errors.email && <p className="mt-1 text-sm text-danger">{errors.email.message}</p>}
            <EmailSuggestion
              suggestions={suggestions}
              onPick={(s) => {
                setValue('email', s, { shouldValidate: true });
                setSuggestions([]);
                setCheckedEmail(s);
              }}
            />
            {suggestions.length > 0 && <p className="mt-1 text-xs text-muted">Or keep what you typed and press Sign up again.</p>}
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-ink">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              className={inputClass}
              {...register('password', passwordRules)}
            />
            {!errors.password && <p className="mt-1 text-xs text-muted">{PASSWORD_RULE}.</p>}
            {errors.password && (
              <p className="mt-1 text-sm text-danger">{errors.password.message}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="confirmPassword"
              className="block text-sm font-medium text-ink"
            >
              Confirm password
            </label>
            <input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              className={inputClass}
              {...register('confirmPassword', {
                required: 'Please confirm your password',
                validate: (v) => v === getValues('password') || 'Passwords do not match',
              })}
            />
            {errors.confirmPassword && (
              <p className="mt-1 text-sm text-danger">{errors.confirmPassword.message}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
          >
            {isSubmitting ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="mt-6 text-center text-base text-muted">
          Already have an account?{' '}
          <button
            type="button"
            onClick={onShowLogin}
            className="font-medium text-link hover:text-link-hover"
          >
            Log in
          </button>
        </p>
      </div>
    </div>
  );
}
