# Groupites

Groupites helps university students find people for activities: a study group, a pickup game, a
band, a hike. Students post what they want to do, others press **I'm interested**, and everyone
who joined gets a group chat. You can browse cards by category, search people and posts, see what's
nearby on a map, match with people who share your interests, and message them.

Safety is built in: students verify their university email, only verified students can post, every
post is checked for hate, harassment, sexual content and spam before it goes live, and in-person
meet-ups come with a short safety notice and Report / Block.

## Contents

- [Tech stack](#tech-stack)
- [Quick start (fresh Codespace or laptop)](#quick-start-fresh-codespace-or-laptop)
- [Environment variables](#environment-variables)
- [Seed data and demo logins](#seed-data-and-demo-logins)
- [Tests](#tests)
- [Useful scripts](#useful-scripts)
- [Project layout](#project-layout)
- [Deploying (Render)](#deploying-render)
- [Common errors](#common-errors)

## Tech stack

| Part | What we use |
|---|---|
| Frontend | React 19 + Vite, Tailwind CSS, react-hook-form, Leaflet (maps), Socket.io client |
| Backend | Node.js + Express 5, Socket.io (live chat and notifications) |
| Database | MongoDB with Mongoose (shared database on MongoDB Atlas) |
| Login | JWT tokens, passwords hashed with bcrypt |
| Security | Helmet headers, express-validator + express-mongo-sanitize, login lockout, only our frontend may call the API |
| AI | Gemma (via Google's Gemini API) for post moderation and sorting skills into cards, with Gemini Flash Lite as a fast backup |
| Pictures | Cloudinary (uploads + optional picture moderation) |
| Email | Brevo (university email verification codes) |
| Hosting | Render (backend Web Service + frontend Static Site) |

## Quick start (fresh Codespace or laptop)

You need **Node.js 20 or newer** (we use 24) and **npm**. Codespaces already have both.

**1. Get the code**

```bash
git clone https://github.com/ucmo-cs/f26-groupites.git
cd f26-groupites
git checkout niki
```

(In a Codespace the code is already there: open a terminal and `cd` into the repo.)

**2. Install**

```bash
cd backend && npm install
cd ../frontend && npm install
cd ..
```

**3. Create `backend/.env`**

```bash
cp backend/.env.example backend/.env
```

Open `backend/.env` and fill in at least:

- `MONGO_URI`: the team's Atlas address (ask a teammate; never commit it). It must end with
  `/groupites?retryWrites=true&w=majority`.
- `JWT_SECRET`: any long random string. Make one with
  `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

Everything else is optional for local development (see [Environment variables](#environment-variables)).
The frontend needs no `.env` locally.

**4. Start the backend** (terminal 1)

```bash
cd backend
npm start
```

You should see `MongoDB connected: ...mongodb.net/groupites` and `API running on port 5000`.

**5. Start the frontend** (terminal 2)

```bash
cd frontend
npm run dev
```

Open **http://localhost:5173**. In a Codespace, open the **Ports** tab and click the globe next to
port **5173** (the Codespace address is allowed automatically; you don't need to make port 5000 public).

**6. Log in**

Use the demo account `user13@seed.test` / `Password123` (a verified student who can post), or sign
up yourself. If the seed accounts don't exist yet, run `npm run seed` in `backend` first (see below).

## Environment variables

All backend settings live in `backend/.env` (copy `backend/.env.example`). It is gitignored; on
Render they are set in each service's **Environment** tab instead.

### Backend

| Variable | Needed? | What it's for |
|---|---|---|
| `MONGO_URI` | **Required** | MongoDB address. Team Atlas database: `mongodb+srv://USER:PASS@cluster.../groupites?retryWrites=true&w=majority` |
| `JWT_SECRET` | **Required** | Signs login tokens. Changing it logs everyone out. |
| `PORT` | Optional | API port, default `5000` (Render sets it itself). The Vite proxy expects 5000. |
| `CLIENT_ORIGINS` | On Render | Frontend address(es) allowed to call the API, comma separated, e.g. `https://groupites.onrender.com`. Empty locally (localhost:5173 and your Codespace address are allowed). |
| `NODE_ENV` | Optional | `production` on a live server: missing email/AI settings become errors instead of dev fallbacks. Render counts as production automatically. |
| `GEMINI_API_KEY` | Recommended | Google AI Studio key (https://aistudio.google.com/apikey). Powers post moderation and skill sorting. |
| `GEMINI_BASE_URL` | With the key | `https://generativelanguage.googleapis.com/v1beta` (just this, not a whole curl command) |
| `GEMINI_MODEL` | Optional | Main model, default `gemma-4-26b-a4b-it` |
| `GEMINI_BACKUP_MODEL` | Optional | Fast backup when Gemma is busy or slower than 8 s, default `gemini-flash-lite-latest` |
| `DO_INFERENCE_BASE_URL`, `DO_MODEL`, `DO_MODEL_ACCESS_KEY` | Old | DigitalOcean AI, only used when `GEMINI_API_KEY` is empty |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Recommended | Post pictures. Without them pictures are stored in MongoDB (fine for a laptop, not for Atlas's 512 MB). |
| `CLOUDINARY_MODERATION` | Optional | `aws_rek` after turning on Cloudinary's *Amazon Rekognition AI Moderation* add-on. Empty = picture posts wait for an admin. |
| `BREVO_API_KEY`, `EMAIL_FROM` | On Render | Sends the 6-digit verification codes. Locally, without them, the code is printed in the backend terminal. |
| `ADMIN_EMAILS` | Optional | Comma-separated emails that may use the Admin page (or use `scripts/make-admin.js`). |
| `API` | Tests only | Backend address for `npm test`, default `http://localhost:5000` |
| `SOURCE_URI`, `TARGET_URI` | Scripts only | For `scripts/copy-to-atlas.js` |

### Frontend

| Variable | Needed? | What it's for |
|---|---|---|
| `VITE_API_URL` | On Render | Backend address, e.g. `https://groupites-api.onrender.com`. Leave empty locally: Vite forwards `/api` and `/socket.io` to `localhost:5000`. Read at **build** time, so redeploy after changing it. |

### What happens without the optional keys (locally)

- **No Gemini key:** posts are only checked against the blocked-words list and go live; new skills
  are sorted by keywords.
- **No Cloudinary moderation:** posts with pictures wait as "pending" until an admin approves them.
- **No Brevo key:** verification codes appear in the backend terminal:
  `[email not set up - development copy] ... Your Groupites verification code is 123456`.

## Seed data and demo logins

```bash
cd backend
npm run seed        # 15 demo accounts with posts, likes, matches, chats and notifications
npm run seed:tags   # the shared list of skills & interests (once per database)
```

- Everyone's password is `Password123`. Emails are `user1@seed.test` … `user15@seed.test`.
- **`user13@seed.test` (Taylor Nguyen) is the only verified student**, so it is the one seeded
  account that can create posts. The others can browse, join posts and chat.
- Re-running `npm run seed` first removes the old `@seed.test` accounts and everything they made.
  Real accounts are never touched.
- On the shared Atlas database, seeding affects the whole team, so check with each other first.

## Tests

The tests are scripts that call the running backend.

```bash
cd backend
npm run seed      # once, for the test accounts
npm start         # in another terminal
npm test          # all of them
npm test -- moderation   # only scripts whose name contains "moderation"
```

`npm test` prints `PASS` / `FAIL` per script and a total. While it runs, it lets the test accounts
user1–user4 post (they aren't verified otherwise) and resets them afterwards.

Some tests make real AI calls when a Gemini key is set, so a full run takes a minute or two. If Gemma
is slow and the backup is busy, a test post may be held as "pending" (that is the intended
safety rule); run it again.

## Useful scripts

All from `backend/`:

| Command | What it does |
|---|---|
| `node scripts/copy-to-atlas.js "<atlas uri>"` | Copies every collection and index from the local database to Atlas. Refuses to overwrite data unless you add `--replace`. |
| `node scripts/make-admin.js you@example.edu` | Makes an account an admin (Admin page: approve / reject pending posts). `--remove` undoes it. |
| `node scripts/scan-secrets.js` | Looks for keys, JWT secrets and database passwords in the whole git history (`--current` for the files as they are now). |
| `node scripts/update-universities.js` | Refreshes `data/universities.json` (email domain → university) from the public university-domains-list. |
| `npm run seed`, `npm run seed:tags` | Demo data, see above. |

## Project layout

```
backend/
  server.js            Express app: security headers, routes, database connection, Socket.io
  socket.js            live chat and notifications
  routes/              one file per area (auth, posts, search, admin, ...)
  models/              Mongoose schemas (User, Post, Tag, ...)
  middleware/          auth (JWT) and validate (input checks)
  utils/               ai, moderation, verification, email, cloudinary, distance, ...
  data/                universities.json, blocked-words.json
  scripts/             seed, tests (test-*.js), copy-to-atlas, make-admin, ...
frontend/
  src/pages/           one component per page (Home, Feed, Find, Settings, Admin, ...)
  src/components/      shared pieces (VerifiedBadge, MeetSafely, NearbyMap, GroupChat, ...)
  src/utils/           api address, auth, time, places, ...
shared/                card categories and themes, used by both sides
render.yaml            Render blueprint for both services
```

## Deploying (Render)

`render.yaml` describes both services (free plan, auto-deploy from the `niki` branch):

1. render.com → **New → Blueprint** → pick this repo → Apply.
2. Fill in the secrets it asks for (`MONGO_URI`, `GEMINI_API_KEY`, Cloudinary, Brevo, `ADMIN_EMAILS`, ...).
   `JWT_SECRET` is generated by Render.
3. When both are live: set `CLIENT_ORIGINS` on **groupites-api** to the frontend address, and
   `VITE_API_URL` on **groupites** to the API address, then **Manual Deploy → Clear build cache & deploy**
   the frontend.
4. In Atlas → **Network Access**, allow `0.0.0.0/0` (Render's free plan has no fixed IP).

The free backend sleeps after 15 idle minutes; the first request then takes about 50 seconds.

## Common errors

| You see | Why | Fix |
|---|---|---|
| `MONGO_URI is not set` | No `backend/.env`, or it's in the wrong folder | Create `backend/.env` from `.env.example` (step 3) |
| `MongoDB connection failed ... bad auth` | Wrong user/password in `MONGO_URI` | Check Atlas → Database Access. Special characters in the password must be URL-encoded (`@` → `%40`). |
| `MongoDB connection failed ... querySrv / timed out` | Your IP isn't allowed, or the address is wrong | Atlas → Network Access → allow `0.0.0.0/0`; re-copy the address from Atlas → Connect |
| Data shows up in a database called `test` | `MONGO_URI` has no database name | Add `/groupites` before the `?` |
| `This website is not allowed to use the Groupites API` (403) | The page's address isn't allowed | Set `CLIENT_ORIGINS` to the exact frontend address (no slash at the end) and restart the backend |
| `Blocked request. This host is not allowed` (Vite) | Opening the dev server under an unknown host | Codespaces is already allowed; for other hosts add them to `server.allowedHosts` in `frontend/vite.config.js` |
| Frontend loads but every request fails / `ECONNREFUSED` in the Vite terminal | The backend isn't running, or not on port 5000 | Start it with `npm start` in `backend`; keep `PORT=5000` (on macOS, AirPlay can take 5000: turn it off or change both `PORT` and the proxy in `vite.config.js`) |
| `EADDRINUSE: address already in use :::5000` | A backend is already running | Stop the other one (Ctrl+C in its terminal) |
| `Cannot reach the backend at http://localhost:5000` from `npm test` | Tests need the backend running | Start it in another terminal (and `npm run seed` once) |
| `Only verified students can create posts` | The account isn't verified | Verify a university email in **Settings**, or use `user13@seed.test` |
| Verification code never arrives | Locally: it's printed in the backend terminal. On Render: Brevo setup or spam | Check the terminal; check `BREVO_API_KEY` / `EMAIL_FROM` (a sender verified in Brevo) and the spam folder |
| My post says "Waiting for review" | The AI check failed or took over 8 s, or it has pictures and picture moderation is off | It's re-checked every 10 minutes; an admin can approve it on the Admin page |
| `Your post wasn't published because it looks like it contains ...` | The blocked-words list or the AI flagged it | Change the text; the word lists are in `backend/data/blocked-words.json` |
| Gemini errors: `model not found` / `403` | Wrong model name or key | Check `GEMINI_MODEL` and the key in Google AI Studio. `GEMINI_BASE_URL` must be just `https://generativelanguage.googleapis.com/v1beta` |
| Live site: first page takes ~50 s | Render's free backend was asleep | Normal on the free plan; it's fast after that |
| Live site: refreshing `/messages` shows Not Found | The rewrite rule is missing | `render.yaml` adds `/* → /index.html`; re-apply the Blueprint |
