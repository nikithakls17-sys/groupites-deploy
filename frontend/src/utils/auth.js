// Token is stored by App.jsx on login/signup
export const authHeaders = () => ({
  Authorization: `Bearer ${window.localStorage.getItem('groupites-token')}`,
});

// Logged-in user's id, read from the JWT payload ({ id }). Null if logged out.
// Only for display (e.g. which chat bubbles are mine) — the server still verifies the token.
export const getCurrentUserId = () => {
  const token = window.localStorage.getItem('groupites-token');
  if (!token) return null;
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(window.atob(payload)).id ?? null;
  } catch {
    return null;
  }
};
