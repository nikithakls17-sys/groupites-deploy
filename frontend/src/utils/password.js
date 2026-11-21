// Same rule the backend checks (backend/middleware/validate.js, strongPassword)
export const PASSWORD_RULE =
  'Password must be at least 8 characters and include a lowercase letter, a capital letter and a number';

export const isStrongPassword = (value) =>
  typeof value === 'string' && value.length >= 8 && value.length <= 128 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value);

// For react-hook-form: register('password', passwordRules)
export const passwordRules = {
  required: 'Password is required',
  validate: (v) => isStrongPassword(v) || PASSWORD_RULE,
};
