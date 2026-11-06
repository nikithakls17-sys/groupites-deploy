// Websites allowed to call the API from a browser: only the Groupites frontend.
// Set CLIENT_ORIGINS in .env (comma separated) for a deployed frontend;
// otherwise the Vite dev server addresses are allowed.
const DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

const ALLOWED_ORIGINS = process.env.CLIENT_ORIGINS
  ? process.env.CLIENT_ORIGINS.split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean)
  : DEV_ORIGINS;

// Requests with no Origin header (curl, the server itself) aren't from another website
const isAllowedOrigin = (origin) => !origin || ALLOWED_ORIGINS.includes(origin);

// Rejects browser requests from any other website before they reach a route.
// CORS headers alone only stop the other site reading the reply; this stops the request.
function blockOtherOrigins(req, res, next) {
  if (isAllowedOrigin(req.headers.origin)) return next();
  return res.status(403).json({ message: 'This website is not allowed to use the Groupites API' });
}

module.exports = { ALLOWED_ORIGINS, isAllowedOrigin, blockOtherOrigins };
