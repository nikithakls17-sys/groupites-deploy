// Token is stored by App.jsx on login/signup
export const authHeaders = () => ({
  Authorization: `Bearer ${window.localStorage.getItem('groupites-token')}`,
});
