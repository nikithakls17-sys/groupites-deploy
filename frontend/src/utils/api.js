// Where the backend lives. Set VITE_API_URL when building for a deployed site
// (e.g. https://groupites-api.onrender.com). Left empty in development: then calls go to
// this same address and vite.config.js forwards /api and /socket.io to the local backend.
export const API_URL = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
