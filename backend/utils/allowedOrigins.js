// Websites allowed to call the API from a browser: only the Groupites frontend.
// Set CLIENT_ORIGINS in .env (comma separated) for a deployed frontend;
// otherwise the Vite dev server addresses are allowed (5173), and `npm run preview` (4173).
// In a GitHub Codespace the browser opens the frontend at https://<codespace>-5173.<domain>;
// GitHub sets CODESPACE_NAME and the domain itself, so that address is allowed automatically.
const CODESPACE_ORIGIN =
  process.env.CODESPACE_NAME && process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN
    ? `https://${process.env.CODESPACE_NAME}-5173.${process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`
    : null;
const DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173', 'http://127.0.0.1:4173', CODESPACE_ORIGIN].filter(Boolean);

const ALLOWED_ORIGINS = process.env.CLIENT_ORIGINS
  ? process.env.CLIENT_ORIGINS.split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean)
  : DEV_ORIGINS;

// Requests with no Origin header (curl, the server itself) aren't from another website
const isAllowedOrigin = (origin) => !origin || ALLOWED_ORIGINS.includes(origin);

// Rejects browser requests from any other website before they reach a route.
// CORS headers alone only stop the other site reading the reply; this stops the request.
function blockOtherOrigins(req, res, next) {
  if (isAllowedOrigin(req.headers.origin)) return next();
  // Say which address was refused, so it's easy to fix (it goes in CLIENT_ORIGINS on the API)
  console.warn(`Refused a request from ${req.headers.origin}: add it to CLIENT_ORIGINS if it's our frontend (allowed now: ${ALLOWED_ORIGINS.join(', ')})`);
  return res.status(403).json({ code: 'ORIGIN_NOT_ALLOWED', message: `This website (${req.headers.origin}) is not allowed to use the Groupites API` });
}

module.exports = { ALLOWED_ORIGINS, isAllowedOrigin, blockOtherOrigins };
