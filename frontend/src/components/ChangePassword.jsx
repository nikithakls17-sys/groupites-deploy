import { useState } from 'react';
import { useForm } from 'react-hook-form';
import axios from 'axios';
import { authHeaders } from '../utils/auth';
import { PASSWORD_RULE, passwordRules } from '../utils/password';

const inputClass =
  'mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary';

// Settings: change my password. The current one is required; the new one follows the same
// strength rule as sign-up and is hashed with bcrypt on the server.
export default function ChangePassword({ onUnauthorized }) {
  const [result, setResult] = useState(null); // { ok, message }
  const {
    register,
    handleSubmit,
    getValues,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' } });

  const onSubmit = async ({ currentPassword, newPassword }) => {
    setResult(null);
    try {
      const res = await axios.put('/api/auth/password', { currentPassword, newPassword }, { headers: authHeaders() });
      reset();
      setResult({ ok: true, message: res.data.message });
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setResult({ ok: false, message: err.response?.data?.message || 'Could not change your password. Please try again.' });
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4 rounded-2xl bg-surface p-5 ring-1 ring-line">
      <div className="sm:max-w-[calc(50%-0.5rem)]">
        <label htmlFor="current-password" className="block text-sm font-medium text-ink">
          Current password
        </label>
        <input
          id="current-password"
          type="password"
          autoComplete="current-password"
          className={inputClass}
          {...register('currentPassword', { required: 'Enter your current password' })}
        />
        {errors.currentPassword && <p className="mt-1 text-sm text-danger">{errors.currentPassword.message}</p>}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div>
        <label htmlFor="new-password" className="block text-sm font-medium text-ink">
          New password
        </label>
        <input id="new-password" type="password" autoComplete="new-password" className={inputClass} {...register('newPassword', passwordRules)} />
        {errors.newPassword && <p className="mt-1 text-sm text-danger">{errors.newPassword.message}</p>}
      </div>
      <div>
        <label htmlFor="confirm-new-password" className="block text-sm font-medium text-ink">
          Confirm new password
        </label>
        <input
          id="confirm-new-password"
          type="password"
          autoComplete="new-password"
          className={inputClass}
          {...register('confirmPassword', {
            required: 'Please confirm your new password',
            validate: (v) => v === getValues('newPassword') || 'Passwords do not match',
          })}
        />
        {errors.confirmPassword && <p className="mt-1 text-sm text-danger">{errors.confirmPassword.message}</p>}
      </div>
      </div>
      {!errors.newPassword && <p className="-mt-2 text-xs text-muted">{PASSWORD_RULE}.</p>}
      <button
        type="submit"
        disabled={isSubmitting}
        className="rounded-lg bg-primary px-4 py-2 font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
      >
        {isSubmitting ? 'Changing…' : 'Change password'}
      </button>
      {result && (
        <p role="status" className={`text-sm ${result.ok ? 'text-primary' : 'text-danger'}`}>
          {result.message}
        </p>
      )}
    </form>
  );
}
