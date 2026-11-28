require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const mongoose = require('mongoose');
const auth = require('./middleware/auth');
const { sanitizeInput } = require('./middleware/validate');
const { ALLOWED_ORIGINS, blockOtherOrigins } = require('./utils/allowedOrigins');
const initSocket = require('./socket');
const CategoryCount = require('./models/CategoryCount');
const aiRetry = require('./utils/aiRetry');

const app = express();
// On Render every request comes through Render's proxy. Trust that one hop so req.ip is the
// visitor's real address; otherwise everyone shares one IP and the login limiter
// (utils/loginLimiter.js) would lock out all users after a few wrong passwords from anyone.
// Render sets RENDER=true itself; locally nothing changes.
if (process.env.RENDER) app.set('trust proxy', 1);
// Security headers on every response (nosniff, HSTS, no framing, a strict CSP for anything the
// API itself serves...) and no "X-Powered-By: Express"
app.use(helmet());
// Only the Groupites frontend may call the API (see utils/allowedOrigins.js)
app.use(blockOtherOrigins);
app.use(cors({ origin: ALLOWED_ORIGINS }));
app.use(express.json({ limit: '10mb' })); // posts can carry a few resized pictures
// Remove MongoDB operators ({"$gt": ""}) from request bodies before any route sees them
app.use(sanitizeInput);

app.get('/', (req, res) => res.send('Groupites API is running'));
// The loading screen waits for this: up and connected to the database -> 200
app.get('/api/health', (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ ok: ready });
});

app.get('/api/protected-test', auth, (req, res) => {
  res.json({ message: 'You are authenticated', userId: req.user.id });
});

app.use('/api/users', require('./routes/users'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/posts', require('./routes/posts'));
app.use('/api/posts', require('./routes/postActivity')); // keep before postEdits.js (see file)
app.use('/api/posts', require('./routes/interested'));
app.use('/api/posts', require('./routes/groupChat'));
app.use('/api/posts/mine', require('./routes/myPosts')); // keep before postEdits.js (see file)
app.use('/api/posts', require('./routes/postEdits')); // keep after posts.js (see file)
app.use('/api/messages', require('./routes/messages'));
app.use('/api/connections', require('./routes/connections'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/blocks', require('./routes/blocks'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/search', require('./routes/search'));
app.use('/api/tags', require('./routes/tags'));
app.use('/api/certifications', require('./routes/certifications'));
app.use('/api/places', require('./routes/places'));
app.use('/api/nearby', require('./routes/nearby'));
app.use('/api/map', require('./routes/map'));
app.use('/api/campus-events', require('./routes/campusEvents'));
app.use('/api/plans', require('./routes/plans'));
app.use('/api/feedback', require('./routes/feedback')); // works logged out too
app.use('/api/admin/calendars', require('./routes/adminCalendars')); // keep before /api/admin
app.use('/api/admin', require('./routes/admin'));

// A request bigger than express.json's limit (usually too many big pictures): answer in JSON like
// every other error, instead of Express's HTML error page
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') {
    return res
      .status(413)
      .json({ message: "That's too much to send at once. Pictures must be JPG, PNG or WebP, up to 5 MB each." });
  }
  // Broken JSON in the request body
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'The request body is not valid JSON.' });
  }
  return next(err);
});

if (!process.env.MONGO_URI) {
  console.error('MONGO_URI is not set. Add it to backend/.env (see the README).');
  process.exit(1);
}

mongoose
  .connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 })
  .then(async (m) => {
    // Host and database name only (never the password), so you can see local vs Atlas
    console.log(`MongoDB connected: ${m.connection.host}/${m.connection.name}`);
    await CategoryCount.rebuild(); // start from the real numbers
    // A brand-new database (e.g. a fresh Atlas cluster) gets the skills & interests list
    const tags = await require('./utils/tagsSetup').ensureTags();
    if (tags.added) console.log(`Added ${tags.added} skills & interests to the shared list`);
    const campusEvents = require('./utils/campusEvents');
    await campusEvents.ensureDefaultUniversities(); // UCM's calendar feed, the first time
    campusEvents.start(); // import campus events a minute after start-up, then daily
    const given = await require('./utils/figure').giveMissingFigures(require('./models/User'));
    if (given) console.log(`Gave ${given} older account(s) a random stick figure`);
    aiRetry.start(); // every 10 minutes: re-check tags and posts whose AI check failed
    require('./utils/reminders').start(); // My plans reminders: at start-up (catches up after sleep), then every 5 minutes
    const server = http.createServer(app);
    app.set('io', initSocket(server));
    require('./utils/notify').setIo(app.get('io'));
    const converted = await require('./utils/connections').convertMatches();
    if (converted) console.log(`Turned ${converted} old matches into connections`);
    server.listen(process.env.PORT, () =>
      console.log(`API running on port ${process.env.PORT}`)
    );
  })
  .catch((err) => {
    // Stop instead of staying up without a port, so the problem is obvious (and Render restarts it)
    console.error('MongoDB connection failed:', err.message);
    if (/bad auth|authentication failed/i.test(err.message)) {
      console.error('Check the username and password in MONGO_URI (Atlas > Database Access).');
    } else if (/ENOTFOUND|querySrv|timed out|Server selection/i.test(err.message)) {
      console.error('Check the cluster address, and that Atlas > Network Access allows your IP (or 0.0.0.0/0).');
    }
    process.exit(1);
  });