# Groupites: technical guide

This guide explains how Groupites works inside, for the team to understand and explain every part
during the presentation and the Q&A. The [README](../README.md) covers setup and a feature tour;
this goes deeper. Every section names the files involved, so you can open them and point at the code.

> Everything here describes the code on the `niki` branch as it is now. Where something you might
> expect is **not** in the app, this guide says so (see [Known limits](#15-known-limits-and-future-ideas)).

## Contents

1. [Big picture](#1-big-picture)
2. [Folder structure](#2-folder-structure)
3. [How a request flows (making a post)](#3-how-a-request-flows-making-a-post)
4. [Every feature, start to finish](#4-every-feature-start-to-finish)
5. [Data model](#5-data-model)
6. [All API routes](#6-all-api-routes)
7. [Real-time (Socket.io)](#7-real-time-socketio)
8. [Security](#8-security)
9. [AI](#9-ai)
10. [Environment variables](#10-environment-variables)
11. [Deployment](#11-deployment)
12. [Testing](#12-testing)
13. [Demo data](#13-demo-data)
14. [Run it locally, step by step](#14-run-it-locally-step-by-step)
15. [Known limits and future ideas](#15-known-limits-and-future-ideas)
16. [Likely professor questions](#16-likely-professor-questions)

---

## 1. Big picture

**What Groupites does.** University students find people to do things with: a study group, a
pickup game, a band, a hike, a craft night. Someone posts what they want to do and how many people
they need; others press **I'm interested** and land in a group chat for that post. A 3D map shows
open posts, people who are "free right now" and campus events around you, each as a stick-figure
character. Verified students (checked by a code sent to their university email) are the only ones
who can post, and every post is checked by AI for hate, harassment, sexual content and spam.

**The stack and why we chose each piece.**

| Piece | What it does for us | Why this one |
|---|---|---|
| **React 19** (`frontend/`) | Builds the user interface out of components (one per page, plus shared pieces) | The most common UI library; lots of help online; the whole team knows it |
| **Vite 8** (`frontend/vite.config.js`) | Dev server with instant reload, and the production build | Much faster than older bundlers; simple config; a proxy sends `/api` to the backend during development |
| **Tailwind CSS 4** | Styling with small utility classes (`rounded-xl px-4 text-muted`) | No separate CSS files to keep in sync; themes work by swapping colour variables |
| **Node.js + Express 5** (`backend/server.js`) | The API: receives requests, checks them, talks to the database | JavaScript on both sides (one language for the team); Express is small and well known |
| **MongoDB Atlas + Mongoose 9** (`backend/models/`) | Stores users, posts, chats, etc. | Data is document-shaped (a post with its location, moderation info and campus event inside it); Atlas has a free hosted tier; Mongoose adds schemas, defaults and validation |
| **Socket.io 4** (`backend/socket.js`, `frontend/src/services/socket.js`) | Live chat, "typing…", "seen by", live notifications | Handles reconnecting and fallbacks for us; rooms make "send to everyone in this chat" one line |
| **MapLibre GL + OpenFreeMap** (`frontend/src/components/LivingMap.jsx`, `frontend/src/utils/mapStyle.js`) | The 3D map on Home | Free and open source, no API key or billing (unlike Google Maps/Mapbox); OpenFreeMap serves free map tiles. **Leaflet** (`NearbyMap.jsx`) is the fallback for devices without WebGL |
| **Google Gemma + Gemini Flash Lite** (`backend/utils/ai.js`) | Post moderation, sorting skills into cards, tagging campus events, map bubble text, describing a character in words | Gemma is an open model available free through Google's Gemini API; Flash Lite is a fast backup when Gemma is busy or slow |
| **Brevo** (`backend/utils/email.js`) | Sends the 6-digit verification emails | Free tier, simple HTTP API (no SMTP setup), works from Render |
| **Cloudinary** (`backend/utils/cloudinary.js`) | Stores post pictures, optional picture moderation | Keeps big images out of the 512 MB free database; free tier |
| **Render** (`render.yaml`) | Hosts the API (Web Service) and the frontend (Static Site) | Free plan, deploys automatically from GitHub, one Blueprint file describes both services |

**Other libraries worth knowing** (from `backend/package.json` and `frontend/package.json`):
`bcrypt` (password hashing), `jsonwebtoken` (login tokens), `helmet` (security headers), `cors`,
`express-validator` + `express-mongo-sanitize` (input checks), `country-state-city` (place lists),
`axios` (frontend HTTP calls), `react-hook-form` (forms), `lucide-react` (icons), `oxlint` (linter).

---

## 2. Folder structure

```
f26-groupites/
├── backend/                  The API (Node + Express + Socket.io)
│   ├── server.js             Starts everything: security middleware, routes, database, background jobs, Socket.io
│   ├── socket.js             Real-time server: login check, rooms, typing / seen events
│   ├── middleware/
│   │   ├── auth.js           Checks the "Authorization: Bearer <JWT>" header, sets req.user.id
│   │   └── validate.js       Input rules (express-validator) + stripping "$" operators from bodies
│   ├── routes/               One file per area; each file is an Express router (see section 6)
│   ├── models/               23 Mongoose schemas (see section 5)
│   ├── utils/                The logic the routes share (AI, moderation, email, reminders, map spots, ...)
│   ├── data/
│   │   ├── universities.json Email domain → university name (e.g. ucmo.edu → University of Central Missouri)
│   │   └── blocked-words.json Word lists for hate, harassment, sexual content and spam
│   └── scripts/              Seeds, tests (test-*.js), the test runner, admin and maintenance scripts
├── frontend/                 The website (React + Vite + Tailwind)
│   ├── index.html            The single HTML page; React draws everything inside <div id="root">
│   ├── vite.config.js        Dev server, proxy of /api and /socket.io to localhost:5000
│   ├── .oxlintrc.json        Linter rules (incl. no undefined variables/components)
│   └── src/
│       ├── main.jsx          Entry point: sets the API address, applies the theme, renders <App/> in an error boundary
│       ├── App.jsx           The "router": which page is shown, the URL, login state, setup steps, tour, pop-ups
│       ├── pages/            One component per page (Home, Cards, Feed, PostPage, Find, Messages, Me, Settings, Admin, ...)
│       ├── components/       Shared pieces (LivingMap, StickFigure, GroupChat, MeetSafely, Tour, ErrorBoundary, ...)
│       ├── services/         socket.js (one shared Socket.io connection), messageService.js
│       └── utils/            api.js (API address), auth.js (token), theme.js, safeData.js, time.js, ...
├── shared/                   JSON read by BOTH sides, so they never disagree
│   ├── categories.json       The 15 cards in 5 groups, with blurbs and keywords
│   ├── figure.json           Every stick-figure option (colours, body, hair, eyes, gestures, hats, accessories, aids)
│   ├── themes.json           The 6 themes' colours, light and dark
│   └── survey.json           The feedback survey's questions
├── docs/                     Screenshots, brand preview, this guide
└── render.yaml               Render Blueprint: both services, their build commands and environment variables
```

**There is no `controllers/` folder.** Each route file holds its handlers directly; logic that
several routes share lives in `backend/utils/`. When someone asks "where is the controller?", the
answer is "the handler function inside the route file, plus the helpers in `utils/`".

**There is no React Router either.** `App.jsx` keeps the current page in state and keeps the
address bar in sync (`pageFromPath` / `PAGE_PATHS`), so links like `/cards` or `/posts/<id>` work.

---

## 3. How a request flows (making a post)

The example: a verified student writes "Pottery night downtown, need 2 more" and presses **Post**.

```mermaid
sequenceDiagram
    participant B as Browser (React)
    participant API as Express API
    participant AI as Gemma / Flash Lite
    participant C as Cloudinary
    participant DB as MongoDB Atlas
    participant S as Socket.io
    B->>API: POST /api/posts  (Authorization: Bearer JWT, JSON body)
    API->>API: helmet, origin check, CORS, JSON parse, strip "$" keys
    API->>API: auth (JWT) → validate(rules.createPost) → requireSetup → requireVerified
    API->>API: check card, mode, people needed, date, length, pictures
    API->>AI: moderateText(text): word list first, then the AI (8 s limit)
    AI-->>API: { allowed, categories }
    API->>C: storeImagesChecked(pictures) (if any)
    API->>DB: Post.create({... status: live or pending ...})
    API->>DB: CategoryCount.bump(card)
    API-->>B: 201 + the post (or 400 POST_REJECTED with the reason)
    API->>S: notifyNewPostLater(): connections + people whose skills fit
    S-->>B: "notify" event to those users → badge + pop-up
```

Step by step, with the files:

1. **Browser.** `frontend/src/pages/NewPost.jsx` (the Post tab) collects the card, text, pictures
   (resized in the browser by `utils/images.js`), online/in person, the date and "how many people".
   It calls `axios.post('/api/posts', body, { headers: authHeaders() })`.
   - `utils/auth.js` adds `Authorization: Bearer <token>`; the token was saved in `localStorage`
     (`groupites-token`) at login.
   - `main.jsx` sets `axios.defaults.baseURL = VITE_API_URL` on the live site; locally the Vite
     proxy forwards `/api` to `localhost:5000`.
2. **Express middleware, in order** (`backend/server.js`): `helmet()` security headers →
   `blockOtherOrigins` (only our frontend's address) → `cors` → `express.json({ limit: '10mb' })` →
   `sanitizeInput` (removes keys starting with `$`).
3. **The route** `router.post('/', auth, validate(rules.createPost), requireSetup, requireVerified, …)`
   in `backend/routes/posts.js`:
   - `middleware/auth.js` verifies the JWT and sets `req.user.id`.
   - `validate(rules.createPost)` checks types and lengths (`middleware/validate.js`).
   - `requireSetup` (`utils/setup.js`): profile and at least one skill done.
   - `requireVerified` (`utils/verification.js`): only verified students may post (403 otherwise).
4. **Business checks in the handler:** a real card, `in-person` or `online`, a sensible people range
   (`utils/peopleRange.js`), a valid future date (`utils/eventDate.js`), at most 2000 characters,
   pictures JPG/PNG/WebP up to 5 MB (`utils/pictures.js`). A tagged campus event must be from the
   student's own university ("Go together").
5. **Moderation** (`utils/moderation.js`): the blocked-words list first (instant), then the AI.
   Rejected → `400 { code: 'POST_REJECTED', message }` and nothing is saved. AI failed or too slow
   → saved as `pending` (hidden until the retry job or an admin approves it).
6. **Pictures** go to Cloudinary (`utils/cloudinary.js storeImagesChecked`), or stay in the
   database as data URLs if Cloudinary isn't configured.
7. **Map spot** (`utils/mapPlaces.js spotForNewPost`): in-person posts get a point 150–300 m from
   where the poster is (or 300–1200 m from their city centre), never the exact place.
8. **Database:** `Post.create(...)` (`models/Post.js`), then `CategoryCount.bump()` keeps the card
   counts fast.
9. **Response:** `201` with the post as the frontend needs it (`toPost()`), plus a friendly
   `notice` if it is waiting for review.
10. **After the response:** `notifyNewPostLater()` (`utils/notify.js`) tells the poster's
    connections and people whose skills fit (max 5 a day each, within 25 miles or the same
    city/university). Each gets a `Notification` row and a Socket.io `notify` event, so their badge
    updates and a pop-up appears instantly.

---

## 4. Every feature, start to finish

Each feature lists: **frontend** → **API** → **logic/model** → **background job** (if any).

### 4.1 Sign-up, login and JWT

- **Frontend:** `pages/SignUp.jsx`, `pages/Login.jsx`, `utils/auth.js` (save/read/clear the token),
  `utils/password.js` (the strength hint), `components/EmailSuggestion.jsx` ("Did you mean ucmo.edu?").
- **API:** `POST /api/auth/signup`, `POST /api/auth/login`, `PUT /api/auth/password`,
  `GET /api/auth/email-suggestions` (`routes/auth.js`).
- **How it works:**
  1. Sign-up checks the email and the password rule (8+ characters with a lowercase letter, a
     capital and a number: `PASSWORD_RULE` in `middleware/validate.js`).
  2. The password is hashed with **bcrypt, 10 salt rounds**; only the hash is stored (`User.password`).
  3. Login compares with `bcrypt.compare`. On success the server signs a **JWT** containing only
     `{ id }`, valid for **7 days** (`jwt.sign(..., { expiresIn: '7d' })`).
  4. The browser keeps the token in `localStorage` and sends it as `Authorization: Bearer …` on
     every call and in the Socket.io handshake.
  5. Wrong passwords are counted by `utils/loginLimiter.js`: **5 failures per email or 20 per IP in
     15 minutes lock that email/IP for 15 minutes** (`429` with the minutes to wait).
- **After sign-up**, setup is required before most pages open: profile (name, country, state,
  city, bio) then at least one skill (`utils/setup.js`, `components/SetupSteps.jsx`). Then the
  optional university step and the tour.

### 4.2 University email verification codes

- **Frontend:** `pages/Verify.jsx`, `components/VerifyEmail.jsx`, `components/VerifiedBadge.jsx`;
  also Me › University (`pages/MyUniversity.jsx`).
- **API:** `POST /api/auth/verify/email` (set the university address), `POST /api/auth/verify/send`
  (email a code), `POST /api/auth/verify` (check it), `DELETE /api/auth/verify` (remove it).
- **Logic:** `utils/verification.js`, `utils/universities.js`, `utils/email.js`.
  1. The email's domain must be in `data/universities.json` (thousands of real university
     domains, rebuilt by `scripts/update-universities.js`).
  2. A random **6-digit code** is made and **only its HMAC-SHA256 hash** is stored
     (`User.verifyCode`, keyed with `JWT_SECRET`), so a database leak doesn't reveal codes.
  3. Codes last **10 minutes**; a new one at most **once a minute**; **5 wrong tries** and the
     code stops working. The comparison uses `crypto.timingSafeEqual`.
  4. Brevo sends the email (`https://api.brevo.com/v3/smtp/email`). Without a key, locally, the
     email is printed in the backend terminal instead.
  5. Success sets `verified: true`, `verifiedAt`, `university`, `universityDomain`, and the login
     email becomes the university address (the old one is kept in `emailBeforeVerify`). The badge
     appears, posting unlocks, and Groupites starts looking for the university's calendar (4.3).
  6. **Remove university email** (Settings) or an admin's **Reset verification** undoes it; posts stay.

### 4.3 Campus calendars: auto-discovery, iCal/RSS feeds and admin approval

- **Frontend:** `components/ConnectCalendar.jsx` (Me › University), `pages/University.jsx`
  (Find › University: *Happening at UCM*), `components/AdminCalendars.jsx` (admin).
- **API:** `/api/campus-events/*` (`routes/campusEvents.js`) and `/api/admin/calendars/*`
  (`routes/adminCalendars.js`).
- **Models:** `University` (domain, name, time zone, map position, `calendarFeeds`, `discovery`),
  `CampusEvent`, `CalendarRequest`.
- **Logic:** `utils/calendarConnect.js` (finding feeds), `utils/calendarFeeds.js` (reading them),
  `utils/campusEvents.js` (importing and tagging).

**Finding a calendar by itself (auto-discovery).** When a student verifies at a university with no
calendar, `discoverFor()` runs in the background. It tries the usual places in order:

```
https://www.<domain>/calendar   https://<domain>/calendar   https://calendar.<domain>
https://events.<domain>         https://www.<domain>/events  https://<domain>/events
```

On each page it looks for a feed:
- `<link rel="alternate">` RSS/Atom/iCal links and links ending in `.ics` / `.rss`;
- the calendar systems universities use, recognised from the page or the link:

| System | How we recognise it | Feed we build |
|---|---|---|
| **25Live Publisher** | `25livepub.collegenet.com` in the page or link (e.g. UCM's `webName: "ucmo-calendar"`) | `https://25livepub.collegenet.com/calendars/<name>.ics` |
| **Trumba** | `trumba.com/calendars/...` or Trumba's script | `https://www.trumba.com/calendars/<name>.ics` |
| **Localist** | `LOCALIST_SETTINGS` / `content="Localist"` in the page | `<site>/calendar.ics` |
| **LiveWhale** | LiveWhale markers in the page | `<site>/live/ical/events` |
| **Campus Labs Engage** | `<school>.campuslabs.com/engage` | `.../engage/events.ics` or `.rss` |

The student sees progress ("Looking for <school>'s calendar… Checking …") from
`GET /api/campus-events/connect/status`.

**Pasting a link.** Students can also paste any events page or feed. `cleanLink()` handles
`webcal://`, drops `#…`, and builds feeds from system links. `POST /connect/preview` shows "Found N
events" with titles before anything is saved.

**The trust rule (who approves).** `trusted()` in `utils/calendarConnect.js`:
- the feed is **on the university's own website** (e.g. `events.ku.edu` for `ku.edu`), **or**
- it's a known system **and its calendar name matches the university** (e.g. `ucmo-calendar` for UCM).

Trusted feeds connect straight away ("You connected <school>'s calendar for every student there").
Anything else becomes a `CalendarRequest` with status `pending` for an admin to approve or reject
on the Admin page. **Ask us to connect my school** creates a request without a link. Requests are
limited to **5 a day per university**.

**Safety of fetching.** `safeFetch` refuses `localhost` and private IP addresses (also after DNS
lookup and after each redirect), follows at most 4 redirects, and stops at 8 MB / 10 s. This stops
someone using the feature to probe our server's network (SSRF).

**Reading and importing feeds** (`utils/calendarFeeds.js`, `utils/campusEvents.js`):
1. `parseIcal()` reads `VEVENT`s (`DTSTART`, `DTEND`, time zones, all-day events); `parseRss()`
   reads `<item>`s.
2. Only the **next 30 days** are imported.
3. Each event gets a **fingerprint** (hash of title, time, place, description, link): unchanged
   events are skipped.
4. **Tagging:** events are AI-tagged to cards and skills in batches of 15 (max 150 per run; the
   rest get keyword tags). Tags are reused while the title and description stay the same
   (`tagKey`), so the daily import doesn't spend AI calls on unchanged events.
5. **Schedule:** a minute after the server starts, then every 24 hours (`campusEvents.start()`).
   UCM's 25Live feed is added automatically on a new database (`ensureDefaultUniversities`).
6. Times show in the university's own time zone ("6:00 PM CST").

**Using campus events:** events that fit your skills come first with the reason; *Remind me* adds
them to My plans; **Go together** pre-fills a post tagged with the event so classmates can plan
it in the post's group chat (`GET /api/campus-events/together`).

### 4.4 Posts (including "need N more" and "I'm free right now")

- **Frontend:** `pages/NewPost.jsx` (create), `pages/Feed.jsx` (a card's posts), `pages/PostPage.jsx`
  (one post, `/posts/<id>`), `components/MyPosts.jsx`, `components/PostActivity.jsx`
  (reactions and comments), `components/InterestedButton.jsx`, `components/PostMap.jsx`.
- **API:** `routes/posts.js` (create, list, card counts), `routes/postEdits.js` (get, edit, close,
  delete), `routes/postActivity.js` (reactions: thumbs-up, celebrate, funny, idea; and comments), `routes/interested.js`,
  `routes/myPosts.js`.
- **Model:** `Post` (author, card, text, pictures, `mode`, `peopleNeededMin/Max`, `eventDate`,
  `campusEvent`, `location`, `bubbleTopic`, `status: live|pending|rejected`, `moderation`).
- **"How many people you need"** is the `peopleNeededMin` / `peopleNeededMax` pair
  (`utils/peopleRange.js`). A post like *"need one more for craft night"* is simply a post with
  min = max = 1. *"Skill swap"* is likewise an ordinary post (the demo data has one); there is no
  special post type for either.
- **The feed** (`GET /api/posts?category=&distance=&sort=&q=`) is paged with a cursor
  (`utils/paging.js`), filtered by distance (`utils/distance.js`, "within 10/20/… miles" or "my
  city"), sortable, and hides blocked people.
- **I'm interested** (`PUT /api/posts/:id/interested`) adds you to the post's group chat; the
  author is notified. In-person posts first show the **meet-safely** notice (4.13).
- **Closing / editing / deleting:** only the author. Deleting removes comments, reactions, the
  post's notifications and its Cloudinary pictures.
- **"I'm free right now"** (map button): `POST /api/map/free { activity, hours: 1-4, lat?, lng? }`.
  Activities: coffee, study, sports, food, walk, games, anything. Stored in `FreeNow` about 150–250 m
  from you; a **TTL index on `until`** makes MongoDB delete it automatically when the time is up.

### 4.5 "Make a wish" → plan (not in the current app)

An earlier version had a **Make a wish** page. It was removed when the app moved to five tabs
(commit `4f426a2`, "Five tabs: Home, Find, Post, Chats, Me"). What remains is only a hidden
`wishes` entry in `App.jsx` / `SideNav.jsx` and comments saying a post draft can be pre-filled. The
working "pre-filled post" path today is from campus events (**Go together**). There is **no AI
"wish → plan" feature** in the current code; say so if asked.

### 4.6 Search, filters and "Surprise me" (random)

- **Frontend:** `pages/Find.jsx`, `components/FindTabs.jsx`, `components/SearchBox.jsx`,
  `components/DistanceFilter.jsx`, `components/SortPicker.jsx`, `utils/search.js`, `utils/findSearch.js`.
- **API** (`routes/search.js`):
  - `GET /api/search?q=` → people and posts (up to 20 each, at most 6 words, snippets of 200 chars).
  - `GET /api/search/fun-now` → fun cards posted in the last 3 days and still open, by people at
    your university or within 10 miles.
  - `GET /api/search/university` → posts by students at your university (verified only).
  - `GET /api/search/surprise` → **Surprise me**: a random upcoming or undated post (never your own)
    from your cards or mentioning one of your skills.
  - `GET /api/users/search?interest=&location=` → people by skill and place.
- **Card counts** (`GET /api/posts/categories`) come from `CategoryCount`, kept up to date on every
  post change and rebuilt at start-up.

### 4.7 The 3D map and stick figures

- **Frontend:** `components/LivingMap.jsx` (MapLibre GL, 3D tilt that increases with zoom),
  `utils/mapStyle.js` (OpenFreeMap tiles `https://tiles.openfreemap.org/planet`),
  `components/NearbyMap.jsx` (Leaflet fallback, loaded only when the device has no WebGL),
  `components/StickFigure.jsx` (draws a figure as SVG), `utils/bubble.js` (speech-bubble text).
- **API:** `GET /api/map?bbox=w,s,e,n` (`routes/map.js`) returns posts, "free now" people and campus
  events in the visible area (or within 100 miles of you), plus your own status. `GET /api/nearby`
  feeds the Leaflet version, grouped by city.
- **Privacy:** positions are never exact (4.4); the map shows a figure and a bubble, never an address.
- **Bubble text:** a short topic from keywords (`topicFromText`), improved by the AI where possible
  (`aiTopic`, `utils/mapPlaces.js`).
- **Toggles:** *People* and *Campus events* can be hidden; the choice is remembered in the browser.

### 4.8 Avatar customisation and "describe it in words" (AI)

- **Frontend:** `components/CharacterBuilder.jsx` (Me › Character), `components/StickFigure.jsx`.
- **Options:** all in `shared/figure.json`: colour, body (short/tall/round), hair, eyes, gesture
  (relaxed, wave, cheer, hands on hips, point, many arms), hat, accessory + its colour, and
  accessibility aids (wheelchair, canes, crutches, hearing aid, prosthetic leg).
- **API:** `PUT /api/users/me/figure` (only options in `figure.json` are accepted, checked by
  `validateFigure`), `POST /api/users/me/figure/describe { text }`.
- **Describe in words:** `describeFigure()` in `utils/figure.js` asks the AI to map a sentence
  ("tall with curly hair and a red scarf") onto the allowed option ids only. Anything invalid is
  dropped. If the AI fails, you get a random figure ("Surprise me"). Nothing is saved until you
  press Save. Every new account gets a random figure (`randomFigure`), and older accounts without
  one get one at server start (`giveMissingFigures`).
- Photos (`User.avatar`) also exist; the figure is what the map and lists show.

### 4.9 Connections

- **Frontend:** `pages/Connections.jsx`, `components/ConnectButton.jsx`.
- **API:** `routes/connections.js`: send (`POST /:userId`, accepts if they already asked you),
  accept, decline (they aren't told), remove/cancel, status, and suggestions.
- **Model:** `Connection { requester, recipient, pair (unique), status: pending|accepted }`. `pair`
  is the two ids sorted and joined, so two people can only ever have one connection row.
- **People you may want to know** (`utils/connections.js suggestionsFor`): up to 10, ranked by shared
  skills, then same university, then distance, each with a reason ("3 shared skills: guitar,
  hiking…", "Also at UCM", "4 mi away in Warrensburg"). "Not now" hides someone
  (`User.hiddenSuggestions`). Blocked people and example accounts are never suggested.

### 4.10 Chat (direct messages and group chats)

- **Frontend:** `pages/Messages.jsx`, `components/ChatWindow.jsx` (direct), `components/GroupChat.jsx`
  (a post's chat), `services/messageService.js`.
- **Direct messages** (`routes/messages.js`, model `Message`): you can message someone only if you
  are **connected** or **share a post's group chat** (`canMessage`). Example accounts can't be
  messaged. Sent live with the `message:new` event; pages of 50 with "Load earlier"; read marks
  (`readAt`).
- **Group chats** (`routes/groupChat.js`, models `GroupMessage` and `ChatRead`): everyone who wrote
  or pressed Interested on a post. Messages go to the Socket.io room `post:<id>`. **Typing** and
  **Seen by** use the `group:typing`, `group:read` and `group:seen` events (section 7). Leaving a
  post removes you from its room.

### 4.11 Notifications, live pop-ups and settings

- **Frontend:** `pages/Notifications.jsx` (the list, Mark all as read, a Settings button),
  `components/NotificationToasts.jsx` (pop-ups), `components/NotificationSettings.jsx`,
  `utils/useNotifications.js` (badge counts), `utils/openNotification.js` (where a click leads).
- **API:** `routes/notifications.js`: `GET /api/notifications` (badge counts),
  `GET /recent` (the list), `POST /seen`, `POST /read-all`, `GET/PUT /settings`.
- **Model:** `Notification { user, type, actor, post, event, plan, text, read }`. Types:
  `connection_request`, `connection_accepted`, `post_fits_skills`, `connection_post`,
  `campus_event`, `calendar_connected`, `reminder`, `plan_changed`. Messages and "interested" are
  counted from `Message` / `Interest` directly.
- **Creating one:** `utils/notify.js notify()` checks the user's settings, saves the row, and emits
  `notify` to the room `user:<id>`.
- **Settings:** each kind can be switched off (`User.notificationSettings`); switched-off kinds are
  never created, so they never pop up.
- **Pop-ups:** when a `notify` or `message:new` event arrives, the toasts component re-reads the list
  and shows anything new for **4 seconds** with the sender's stick figure; clicking opens it. Nothing
  pops up for notifications that were already there, on the Notifications page, or for the chat
  that's open.
- **Clean-up:** notifications about deleted posts are removed; the list hides ones whose post or
  event is gone.

### 4.12 Reminders (My plans)

- **Frontend:** `pages/MyPlans.jsx`, `components/PlanButton.jsx` (Going / Remind me),
  `components/ReminderBell.jsx` (per-plan timing).
- **API:** `routes/plans.js` (list, going, not going, per-plan reminder, stop, all off, defaults,
  my time zone).
- **Model:** `Plan { user, kind: post|event, post|event, timing, customMinutes, start, timezone,
  sent.morning, sent.before, status: active|cancelled }`.
- **Background job** (`utils/reminders.js`): runs **at start-up and every 5 minutes**. It looks for
  "due by now and not sent yet", so after Render's free server sleeps it **catches up** instead of
  skipping. Timings: **8 AM the morning of** (in your time zone, default `America/Chicago`), **1 hour
  before**, both, a custom time, or off. Reminders appear in Notifications and, if turned on, by
  email. If the post/event is moved or cancelled, a `plan_changed` notification says so.

### 4.13 Posts that might interest you

There's no separate "recommended" page. Instead several features point you to things that fit:
- **`post_fits_skills` notifications:** a new post in one of your cards or mentioning your skills,
  within 25 miles or in your city/university, **max 5 a day** (`utils/notify.js`).
- **`connection_post`:** a connection posted something.
- **`campus_event` notifications:** campus events that fit your skills, **max 3 a day**.
- **My Cards** (`GET /api/tags/my-cards`): the cards your skills fall under come first on Cards.
- **Campus events "fits first"** with the reason, and **Surprise me** (4.6).

### 4.14 Safety labels and the meet-safely notice

- **Verified badge** (`components/VerifiedBadge.jsx`) next to verified students; chats show
  **"Not a verified student"** for others.
- **Example tag** on demo accounts.
- **Meet safely** (`components/MeetSafely.jsx`): a one-line reminder on in-person posts ("pick a
  public place and tell a friend", stronger wording if the poster isn't verified), and a short
  dialog **before joining** an in-person post: safety tips, whether the poster is verified, and
  links to Report / Block. Joining only happens after **I understand**.
- **Report / Block** (`components/SafetyActions.jsx`, `routes/reports.js`, `routes/blocks.js`,
  `utils/blocks.js`): reports go to the admins (spam, harassment, inappropriate, fake, other). A block
  works **both ways**: neither person sees the other's posts, map figure or messages.
- `components/BlockedUsers.jsx` in Settings lists and unblocks.

### 4.15 AI moderation

See [section 9](#9-ai) for prompts and fallbacks. In short (`utils/moderation.js`):
1. The **blocked-words list** (`data/blocked-words.json`) catches obvious hate, harassment, sexual
   content and spam instantly.
2. Then **Gemma** judges the text (8 s limit, backup model in parallel).
3. **Allowed** → live. **Rejected** → not saved, with the reason. **AI failed** → saved as
   **pending**, hidden.
4. `utils/aiRetry.js` re-checks pending posts **every 10 minutes** (up to 5 tries, 20 per run).
   Admins can approve/reject on the Admin page (`GET /api/admin/posts`).
5. **Pictures:** Cloudinary's Amazon Rekognition add-on when `CLOUDINARY_MODERATION=aws_rek`;
   otherwise posts with pictures wait for an admin.

### 4.16 The first-time tour

- **Frontend:** `components/Tour.jsx` + `Tour.css`, wired in `App.jsx`.
- **Steps** (`TOUR_STEPS`): Your profile → Skills & interests → Your university → Cards → The map,
  then "You're all set!". It moves between the real pages and highlights the page area; Next /
  Back / Skip, arrow keys and Esc work; it never asks you to tap anything.
- **When it shows:** right after a new account presses **Finish setup** (and the optional university
  step), or at login if setup is done and the tour isn't. Saved on the account:
  `PUT /api/users/me/tour` sets `User.tourDoneAt`, so it doesn't come back on another device.
  **Replay the tour** is in Settings and About.

### 4.17 The feedback survey

- **Frontend:** `components/FeedbackButton.jsx` (on every page, even logged out), questions from
  `shared/survey.json`: four **1–10 sliders** (ease, look, use again, useful at your university),
  multiple choice (what did you try, favourite part, …), "Anything else?" and an optional
  screenshot. Device info (screen, window, touch, light/dark, language) is attached for bug reports.
- **API:** `POST /api/feedback` (public), admin: `GET /api/feedback/admin`, `/summary` (averages and
  counts per answer), `/csv`, `PATCH /:id` (mark done).
- **Admin view:** `components/AdminFeedback.jsx` on the Admin page: number of responses, the average
  per slider, a bar chart per question, every response newest first with its date, and a CSV download.

### 4.18 The About page

`pages/About.jsx` + `About.css`: "How it works" in four animated steps, safety rules, and
**Replay the tour**. Animations respect *reduce motion*.

### 4.19 Themes

- `shared/themes.json` defines 6 themes, **Warm Latte, Blush, Classic, Strawberry Milk, Coral
  Sunset, Matcha**, each with light and dark colours.
- `frontend/src/utils/theme.js` writes them as CSS variables on `:root`; Tailwind classes like
  `bg-surface text-ink` use those variables, so switching theme is instant and needs no reload.
- `main.jsx` applies the saved theme **before the first paint** (no flash). The choice is saved on
  the account (`PUT /api/users/me/theme`) so it follows you between browsers.
- `scripts/test-theme-contrast.js` checks every theme's text contrast.

### 4.20 Error boundary and auto-reload

- `components/ErrorBoundary.jsx` wraps the whole app (`main.jsx`) and each page (`App.jsx`, reset
  when you change page). A crash shows **"Something went wrong on this page"** with Reload / Go to
  Home instead of a blank screen.
- **After a new version is published**, a tab that was already open may ask for a code file that no
  longer exists ("Failed to fetch dynamically imported module"). The boundary **reloads once**
  (remembered in `sessionStorage` so it can't loop), then shows **"Groupites was updated"**.
- `utils/safeData.js` gives safe defaults for API answers (empty lists, "Unnamed user", map items
  without a position skipped) so missing data can't crash Cards, the feed, posts, profiles or maps.

### 4.21 Smaller pieces worth knowing

- **Skills & interests** (`pages/Interests.jsx`, `routes/tags.js`, `models/Tag.js`,
  `utils/sortInterests.js`): typed skills are checked by the AI (real skill? canonical name? which
  cards?) and merged with similar ones ("Added as React"); keyword fallback when the AI fails.
- **Certifications** (`components/Certifications.jsx`, `routes/certifications.js`).
- **Places** (`routes/places.js`): country → state → city lists from `country-state-city`.
- **Loading screen** (`components/Splash.jsx`): "Building the name" while `/api/health` wakes
  Render's sleeping server; after 10 s it says the free server is waking up.
- **Admin page** (`pages/Admin.jsx`): pending posts, users (reset verification), calendars and
  requests, feedback, and the **AI status** card (`components/AdminAiStatus.jsx`: does the key work
  right now, model in use, calls today, rate limits, keyword fallbacks).

---

## 5. Data model

23 Mongoose models in `backend/models/`. Most have `createdAt` / `updatedAt` (timestamps).

| Model | Important fields | Notes |
|---|---|---|
| **User** | `name`, `email` (unique), `password` (bcrypt hash), `bio`, `skills[]`, `interests[]`, `categories[]`, `city`, `state`, `country`, `lat`, `lng`, `timezone`, `figure` {colour, body, …}, `avatar`, `theme`, `themeMode`, `university`, `universityDomain`, `verified`, `verifiedAt`, `emailBeforeVerify`, `verifyCode` {hash, expiresAt, attempts, sentAt, email} (never returned by queries: `select: false`), `role: member/admin`, `demo`, `notificationSettings.*`, `reminderSettings` {timing, email}, `hiddenSuggestions[]`, `tourDoneAt` | Index on `lat+lng` for distance queries |
| **Post** | `author→User`, `category` (one of 15 cards), `text`, `images[]`, `mode: in-person/online`, `peopleNeededMin/Max`, `eventDate`, `campusEvent` {id, title, start, …}, `location` {lat, lng}, `bubbleTopic`, `closed`, `status: live/pending/rejected`, `moderation` {by, reason, categories, imagesPending, attempts, checkedAt} | Indexes on card+date, status, location |
| **Interest** | `post→Post`, `user→User` | "I'm interested"; unique per post+user |
| **Comment** | `post`, `author`, `text` | |
| **Reaction** | `post`, `user`, `kind: thumbs-up/celebrate/funny/idea` | One per person per post |
| **GroupMessage** | `post`, `sender`, `text` | A post's group chat |
| **ChatRead** | `post`, `user`, `lastRead→GroupMessage` | "Seen by" and unread counts |
| **Message** | `sender`, `recipient`, `text`, `readAt` | Direct messages |
| **Connection** | `requester`, `recipient`, `pair` (unique), `status: pending/accepted`, `acceptedAt` | |
| **Notification** | `user`, `type` (8 kinds), `actor→User`, `post`, `event→CampusEvent`, `plan→Plan`, `text`, `read` | |
| **Seen** | `user` (unique), `interestedSeenAt`, `matchesSeenAt` | When the badge was last cleared |
| **Plan** | `user`, `kind: post/event`, `post` or `event`, `timing`, `customMinutes`, `title`, `start`, `allDay`, `timezone`, `sent.morning`, `sent.before`, `status` | Unique per user+post and user+event |
| **FreeNow** | `user` (unique), `activity`, `until`, `lat`, `lng` | TTL index: deleted automatically at `until` |
| **Tag** | `name` (unique), `label`, `categories[]`, `aliases[]`, `source: seed/ai/keywords`, `aiPending`, `aiAttempts` | The shared list of skills & interests |
| **CategoryCount** | `category` (unique), `count` | Live posts per card, for fast card counts |
| **Certification** | `user`, `name`, `issuer`, `skill`, `date`, `link` | |
| **Block** | `blocker`, `blocked` | Unique pair; works both ways in queries |
| **Report** | `reporter`, `reported`, `reason`, `details`, `status: open/reviewed` | |
| **University** | `domain` (unique), `name`, `short`, `lat`, `lng`, `timezone`, `calendarFeeds[]` {url, type, …}, `discovery` {status, at, step, feedUrl} | |
| **CampusEvent** | `domain`, `feedUrl`, `uid`, `title`, `description`, `start`, `end`, `allDay`, `location`, `link`, `cards[]`, `tags[]`, `tagSource: ai/keywords`, `fingerprint`, `tagKey` | Unique per domain+uid |
| **CalendarRequest** | `user`, `studentName`, `domain`, `universityName`, `pageUrl`, `feedUrl`, `source: pasted/discovered/ask`, `feedType`, `timezone`, `preview` {count, titles}, `status: pending/approved/rejected`, `decidedBy`, `decidedAt` | |
| **Feedback** | `user` (optional), `scores` {ease, look, again, uni}, `choices`, `message`, `doing`, `rating`, `screenshot`, `page`, `device` {…}, `status: new/done` | |
| **AiStat** | `day` (unique, "2026-12-01"), `calls`, `ok`, `failed`, `rateLimited`, `timeouts`, `fallbacks`, `byModel`, `fallbackBy`, `lastError`, `lastOkAt` | For the Admin AI status card |

```mermaid
erDiagram
    User ||--o{ Post : writes
    User ||--o{ Interest : "is interested"
    Post ||--o{ Interest : has
    Post ||--o{ Comment : has
    Post ||--o{ Reaction : has
    Post ||--o{ GroupMessage : "group chat"
    User ||--o{ GroupMessage : sends
    Post ||--o{ ChatRead : "read marks"
    User ||--o{ Message : "sends / receives"
    User ||--o{ Connection : "requester / recipient"
    User ||--o{ Notification : receives
    Notification }o--o| Post : about
    Notification }o--o| CampusEvent : about
    Notification }o--o| Plan : about
    User ||--o{ Plan : "is going"
    Plan }o--o| Post : for
    Plan }o--o| CampusEvent : for
    User ||--o| FreeNow : "free right now"
    User ||--o{ Certification : has
    User ||--o{ Block : blocks
    User ||--o{ Report : reports
    University ||--o{ CampusEvent : "domain"
    University ||--o{ CalendarRequest : "domain"
    User ||--o{ CalendarRequest : asks
    Post }o--o| CampusEvent : "Go together"
    User ||--o{ Feedback : sends
```

Users point to universities by `universityDomain` (a string, not an id); campus events and calendar
requests do the same with `domain`.

---

## 6. All API routes

117 routes, all under `/api`. **Logged in** = needs `Authorization: Bearer <JWT>`
(`middleware/auth.js`). **Admin** = logged in and `role: admin` or listed in `ADMIN_EMAILS`
(`utils/admin.js`). **Setup done** = profile and one skill (`utils/setup.js`). **Verified** = a
verified student (`utils/verification.js`). Routes that take input also run `validate(...)` rules.

Two more endpoints live in `server.js`: `GET /api/health` (public; 200 when the database is
connected, used by the loading screen) and `GET /api/protected-test` (logged in; a test).

**`backend/routes/auth.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| POST | `/api/auth/signup` | Public | Create an account `{ email, password, name? }` (strong password rule) → token |
| POST | `/api/auth/login` | Public | Log in `{ email, password }` → JWT (7 days); wrong tries count toward the lockout |
| PUT | `/api/auth/password` | Logged in | Change password (needs the current one; same lockout as logins) |
| POST | `/api/auth/verify/send` | Logged in | Email a new 6-digit code to my university address (at most once a minute) |
| POST | `/api/auth/verify/email` | Logged in | Set the university email to verify (its domain must be a known university) |
| GET | `/api/auth/email-suggestions` | Public | "Did you mean …?" for a mistyped university domain (reveals nothing about accounts) |
| DELETE | `/api/auth/verify` | Logged in | Remove my university email: no badge, no new posts until verified again (posts stay) |
| POST | `/api/auth/verify` | Logged in | Check the code `{ code }` → verified student |

**`backend/routes/users.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/users/search` | Logged in | People by skill and place `?interest=react,piano&location=missouri` |
| PUT | `/api/users/me/tour` | Logged in | `{ done }`: the first-time tour was finished or skipped (or show it again) |
| GET | `/api/users/me` | Logged in | My profile, setup progress, verified, admin, theme, tour status |
| PUT | `/api/users/me` | Logged in | Update my profile (name, bio, place, university, …) |
| PUT | `/api/users/me/location` | Logged in | Set my city / coordinates (used by distance filters and the map) |
| PUT | `/api/users/me/categories` | Logged in | Save my chosen cards |
| PUT | `/api/users/me/theme` | Logged in | Save my theme and light/dark mode on the account |
| PUT | `/api/users/me/figure` | Logged in | Save my stick figure (only options from `shared/figure.json`) |
| POST | `/api/users/me/figure/describe` | Logged in | `{ text }` → a figure the AI built from the description (random if the AI fails); not saved |
| GET | `/api/users/universities` | Logged in | University names already used, so the Profile box suggests the same spelling |
| GET | `/api/users/:id` | Logged in | Another person's public profile (never email or password) |

**`backend/routes/posts.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/posts/categories` | Logged in | Number of posts per card `?distance=city/10/20/…` |
| GET | `/api/posts` | Logged in | A card's feed `?category=&distance=&sort=&q=&cursor=`, paged |
| POST | `/api/posts` | Verified student + setup done | Create a post (moderated; verified students only) |

**`backend/routes/postEdits.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/posts/:id` | Logged in | One post, plus its map spot (null if online) |
| PUT | `/api/posts/:id` | Logged in | Edit my post (re-moderated; removed pictures are deleted from Cloudinary) |
| POST | `/api/posts/:id/close` | Logged in | Mark my post done (people found / event over) |
| DELETE | `/api/posts/:id` | Logged in | Delete my post with its comments, reactions, notifications and pictures |

**`backend/routes/postActivity.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/posts/activity` | Logged in | Reaction and comment counts for a page of posts `?ids=a,b,c` |
| PUT | `/api/posts/:id/reaction` | Logged in + setup done | Set or switch my reaction `{ kind }` (thumbs-up, celebrate, funny, idea) |
| DELETE | `/api/posts/:id/reaction` | Logged in | Remove my reaction |
| GET | `/api/posts/:id/comments` | Logged in | A post's comments, oldest first |
| POST | `/api/posts/:id/comments` | Logged in + setup done | Add a comment `{ text }` |
| DELETE | `/api/posts/:id/comments/:commentId` | Logged in | Delete my comment |

**`backend/routes/interested.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/posts/interested` | Logged in | Interested counts and whether I'm in, for a page of posts `?ids=` |
| PUT | `/api/posts/:id/interested` | Logged in + setup done | I'm interested: joins the group chat, tells the author (no duplicates) |
| DELETE | `/api/posts/:id/interested` | Logged in | Not interested any more (leaves the chat) |
| GET | `/api/posts/:id/interested` | Logged in | Who is interested (only for the post's author) |

**`backend/routes/groupChat.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/posts/:id/chat` | Logged in | Group chat messages, newest 50; `?before=` for older ones |
| POST | `/api/posts/:id/chat` | Logged in + setup done | Send a group chat message `{ text }`; sent live to the room |

**`backend/routes/myPosts.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/posts/mine` | Logged in | My posts, paged |

**`backend/routes/messages.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| POST | `/api/messages` | Logged in + setup done | Send a direct message `{ recipientId, text }` (connections or a shared chat only) |
| GET | `/api/messages/conversations` | Logged in | My direct-message conversations with unread counts |
| GET | `/api/messages/groups` | Logged in | My group chats with unread counts |
| GET | `/api/messages/:otherUserId` | Logged in | Messages with one person, paged (`?before=`) |
| POST | `/api/messages/:otherUserId/read` | Logged in | Mark everything they sent me as read |

**`backend/routes/connections.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/connections` | Logged in | My connections, requests received and requests sent |
| GET | `/api/connections/suggestions` | Logged in | Up to 10 people you may want to know, each with a reason |
| POST | `/api/connections/suggestions/:userId/hide` | Logged in | "Not now": stop suggesting this person |
| GET | `/api/connections/status/:userId` | Logged in | none / connected / sent / received, and whether I can message them |
| POST | `/api/connections/:userId` | Logged in | Send a request (accepts it if they already asked me) |
| POST | `/api/connections/:userId/accept` | Logged in | Accept their request |
| POST | `/api/connections/:userId/decline` | Logged in | Decline their request (they aren't told) |
| DELETE | `/api/connections/:userId` | Logged in | Remove a connection or cancel my request |

**`backend/routes/notifications.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/notifications` | Logged in | Badge counts: messages, connections, notifications, interested |
| GET | `/api/notifications/recent` | Logged in | The notifications list (only kinds I have switched on) |
| POST | `/api/notifications/seen` | Logged in | `{ kind: 'interested' or 'updates' }`: I've looked at them |
| POST | `/api/notifications/read-all` | Logged in | Mark all as read |
| GET | `/api/notifications/settings` | Logged in | Which kinds are on |
| PUT | `/api/notifications/settings` | Logged in | Switch kinds on or off `{ post_fits_skills: false, … }` |

**`backend/routes/plans.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/plans` | Logged in | My plans, soonest first (Me › My plans) |
| GET | `/api/plans/status` | Logged in | `?post=` or `?event=`: am I going, and may I? |
| POST | `/api/plans` | Logged in | `{ post }` or `{ event }`: I'm going / Remind me (posts only if I wrote it or pressed Interested) |
| DELETE | `/api/plans/:id` | Logged in | Not going any more (my own plans only) |
| PUT | `/api/plans/all-reminders` | Logged in | `{ off }`: turn every reminder off or back on (plans stay) |
| GET | `/api/plans/settings` | Logged in | My default reminder timing and email setting |
| PUT | `/api/plans/settings` | Logged in | `{ timing, email }`: change those defaults |
| PUT | `/api/plans/my-timezone` | Logged in | The browser's time zone, for "8 AM the morning of" |
| PUT | `/api/plans/:id/reminders` | Logged in | `{ timing, customMinutes }`: this plan's reminder (the bell) |
| POST | `/api/plans/:id/stop` | Logged in | "Stop reminding me about this" (the plan stays) |

**`backend/routes/map.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/map` | Logged in | Posts, "free now" people and campus events in the map area `?bbox=w,s,e,n` |
| POST | `/api/map/free` | Logged in | I'm free right now `{ activity, hours: 1-4, lat?, lng? }` |
| DELETE | `/api/map/free` | Logged in | Not free any more: my figure leaves the map |

**`backend/routes/nearby.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/nearby` | Logged in | Posts grouped by place, nearest first (the Leaflet map); 400 NO_LOCATION without a city |

**`backend/routes/search.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/search` | Logged in | Search people and posts `?q=` |
| GET | `/api/search/fun-now` | Logged in | Fun cards posted in the last 3 days nearby or at my university |
| GET | `/api/search/university` | Logged in | Posts by students at my university (verified only) |
| GET | `/api/search/surprise` | Logged in | Surprise me: a random upcoming post that fits my cards or skills (never mine) |

**`backend/routes/tags.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/tags` | Logged in | The shared list of skills & interests, grouped by card |
| GET | `/api/tags/mine` | Logged in | My skills & interests |
| GET | `/api/tags/my-cards` | Logged in | The cards my skills fall under (My Cards) |
| POST | `/api/tags/mine` | Logged in | Add a skill (AI-checked and merged with similar ones, e.g. "Added as React") |
| DELETE | `/api/tags/mine/:label` | Logged in | Remove a skill from me (it stays on the shared list) |

**`backend/routes/campusEvents.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/campus-events` | Logged in | My university's events: ones that fit my skills first (with why), then the rest |
| GET | `/api/campus-events/together` | Logged in | Posts planning to go to campus events together |
| POST | `/api/campus-events/connect/preview` | Logged in | `{ url }` → the feed found, a preview (count, titles), and whether it auto-approves |
| POST | `/api/campus-events/connect` | Logged in | Connect the calendar (trusted → now; otherwise an admin request); 5 a day per university |
| GET | `/api/campus-events/connect/status` | Logged in | Progress while we look for the calendar ourselves |
| POST | `/api/campus-events/connect/discover` | Logged in | Start looking for my university's calendar in the background (202) |
| POST | `/api/campus-events/connect/ask` | Logged in | "Ask us to connect my school": a request for the admins |
| GET | `/api/campus-events/connect/mine` | Logged in | My latest calendar request, or null |

**`backend/routes/certifications.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/certifications/user/:userId` | Logged in | Someone's certifications, newest first |
| POST | `/api/certifications` | Logged in | Add a certification `{ name, issuer, skill, date?, link? }` |
| PUT | `/api/certifications/:id` | Logged in | Edit one of mine |
| DELETE | `/api/certifications/:id` | Logged in | Delete one of mine |

**`backend/routes/blocks.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/blocks` | Logged in | People I've blocked |
| POST | `/api/blocks/:userId` | Logged in | Block someone (works both ways; safe to call twice) |
| DELETE | `/api/blocks/:userId` | Logged in | Unblock |

**`backend/routes/reports.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| POST | `/api/reports/:userId` | Logged in | Report someone `{ reason, details? }` |

**`backend/routes/places.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/places/countries` | Public | Country list |
| GET | `/api/places/countries/:country/states` | Public | States of a country |
| GET | `/api/places/countries/:country/states/:state/cities` | Public | Cities of a state, with coordinates |

**`backend/routes/feedback.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| POST | `/api/feedback` | Public (works logged out) | Send a survey response or message, optional screenshot (works logged out) |
| GET | `/api/feedback/admin` | Admin | Every response, newest first `?status=new/done/all` |
| GET | `/api/feedback/admin/summary` | Admin | Number of responses, the average per slider, counts per answer |
| GET | `/api/feedback/admin/csv` | Admin | Every response as a CSV file |
| PATCH | `/api/feedback/admin/:id` | Admin | Mark a response done `{ done }` |

**`backend/routes/admin.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/admin/posts` | Admin | Pending or rejected posts, oldest first |
| POST | `/api/admin/posts/:id/approve` | Admin | Approve a pending post: it goes live |
| POST | `/api/admin/posts/:id/reject` | Admin | Reject a post `{ reason? }`; it stays hidden |
| GET | `/api/admin/users` | Admin | Find accounts by name or email (max 20) |
| POST | `/api/admin/users/:id/reset-verification` | Admin | Undo someone's university verification |
| GET | `/api/admin/ai-status` | Admin | Is the AI key working (tiny test call), models, today's calls, 429s, fallbacks, last 7 days |

**`backend/routes/adminCalendars.js`**

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/api/admin/calendars` | Admin | Every university with its feeds and upcoming event counts |
| POST | `/api/admin/calendars/feeds` | Admin | Add a feed (creates the university if new) |
| DELETE | `/api/admin/calendars/:domain/feeds/:feedId` | Admin | Remove a feed and its events |
| GET | `/api/admin/calendars/requests` | Admin | Calendar requests `?status=pending/approved/rejected` |
| POST | `/api/admin/calendars/requests/:id/:decision` | Admin | Approve or reject a calendar request |
| POST | `/api/admin/calendars/refresh` | Admin | Import feeds now `{ domain? }` |

---

## 7. Real-time (Socket.io)

**Setup** (`backend/socket.js`, created in `server.js` and stored with `app.set('io', io)`):
- The Socket.io server shares the HTTP server with Express.
- `allowRequest` checks the **Origin** (WebSockets skip CORS, so we check it ourselves).
- `io.use(...)` checks the **JWT** from `socket.handshake.auth.token`; no valid token, no connection.
- `utils/notify.js setIo()` lets any route or background job send events.

**Client** (`frontend/src/services/socket.js`): one shared connection, created on demand with
`io(API_URL, { auth: { token } })`, reconnected if you log in as someone else, closed on logout.
Locally Vite proxies `/socket.io` to the backend.

**Rooms:**

| Room | Who is in it | Used for |
|---|---|---|
| `user:<userId>` | Each person's own sockets (every open tab/device) | Personal events: messages, notifications |
| `post:<postId>` (`roomOf()` in `utils/groupChat.js`) | Everyone who wrote or pressed Interested on the post | Group chat messages, typing, seen |

On connect the server joins you to your personal room and to every post chat you belong to.

**Events:**

| Event | Direction | Payload | What it's for |
|---|---|---|---|
| `group:join` | client → server (with ack) | `postId` | Open a post's chat; the server checks you belong first |
| `group:typing` | both ways | `postId, typing` → `{ post, user, typing }` | "… is typing" |
| `group:read` | client → server | `postId, messageId` | I've read up to here |
| `group:seen` | server → room | `{ post, user, lastRead }` | "Seen by …" |
| `group:message` | server → room | the message | New group chat message (sent by `routes/groupChat.js`) |
| `message:new` | server → both people | the message | New direct message |
| `notify` | server → `user:<id>` | `{ type }` | Something new: refresh the badge and show a pop-up |
| `disconnecting` | (built in) | | Stop showing you as typing in your chats |

Typing and read events are only accepted from people in that chat (`inChat()` re-checks if needed).

---

## 8. Security

| Area | What we do | Where |
|---|---|---|
| **Passwords** | bcrypt hash (10 rounds), never stored or logged in plain text; strong-password rule; changing the password needs the current one | `routes/auth.js`, `middleware/validate.js` |
| **Login tokens** | JWT signed with `JWT_SECRET`, holds only the user id, expires in 7 days; checked on every API call and on the socket handshake | `middleware/auth.js`, `socket.js` |
| **Password guessing** | 5 wrong tries per email / 20 per IP in 15 min → locked 15 min (also for "change password"); `trust proxy` on Render so each visitor's real IP counts | `utils/loginLimiter.js`, `server.js` |
| **Only our frontend may call the API** | Requests from any other website's Origin get `403 ORIGIN_NOT_ALLOWED` before reaching a route; CORS allows only the same list; the socket checks it too. List = `CLIENT_ORIGINS` on Render, the dev addresses locally | `utils/allowedOrigins.js` |
| **Input checks** | express-validator rules on every create/update route: types, lengths, real ids, valid emails, coordinates, list sizes → clear `400 { message, errors }` | `middleware/validate.js` |
| **NoSQL injection (the login fix)** | Before the fix, a login body like `{"email": {"$gt": ""}}` reached Mongoose as a query operator and crashed the route (500). Now `sanitizeInput` strips keys starting with `$` or containing `.` from bodies and params, and the email rule requires a real email string, so it fails with a 400. Commit `0ef25b5` | `middleware/validate.js`, `scripts/test-validation.js` |
| **XSS** | Text is stored as typed; React always renders it as text, so `<script>` never runs | (React) |
| **Verified-only posting** | `requireVerified` on `POST /api/posts`; codes hashed, 10-min life, 5 tries, 1 resend a minute | `utils/verification.js` |
| **Moderation** | Word list + AI on every post; pictures checked by Cloudinary or an admin | `utils/moderation.js` |
| **Privacy** | Map spots are offset hundreds of metres; public profiles never include email or password; blocks hide people both ways | `utils/mapPlaces.js`, `routes/users.js`, `utils/blocks.js` |
| **Fetching other sites safely** | Calendar fetching refuses private/local addresses, checks each redirect, limits size and time | `utils/calendarConnect.js` |
| **Security headers** | `helmet()`: nosniff, HSTS, no framing, no `X-Powered-By` | `server.js` |
| **Request size** | JSON bodies up to 10 MB; bigger → a JSON 413 message | `server.js` |
| **Rate limits** | There is **no global request rate limiter**. Limits that exist: login lockout, 1 verification code a minute, 5 calendar requests per university a day, 5 "fits your skills" and 3 campus-event notifications per person a day, AI retry batches of 20 | various |
| **Secrets** | All keys in environment variables (`backend/.env`, gitignored; Render's Environment tab). `JWT_SECRET` is generated by Render. `scripts/scan-secrets.js` searches git history for leaked keys | `.env.example`, `render.yaml` |
| **Admin actions** | `requireAdmin` on every admin route (role or `ADMIN_EMAILS`) | `utils/admin.js` |

---

## 9. AI

**Where the AI is called** (all through `askJSON()` in `backend/utils/ai.js`):

| Use | File | What it asks | If the AI fails |
|---|---|---|---|
| Post moderation | `utils/moderation.js` | Is this post hate, harassment, sexual or spam? `{"allowed": true/false, "categories": [], "reason": ""}` | Post saved as **pending**, re-checked every 10 min, or approved by an admin |
| Sorting skills into cards | `utils/sortInterests.js` | Is this a real skill? Its usual name? Which cards? `{"valid", "canonical", "cards"}` | Keyword match from `shared/categories.json`; retried later |
| Tagging campus events | `utils/campusEvents.js` | Cards and skill tags for 15 events at a time (20 s limit) | Keyword tags |
| Map bubble text | `utils/mapPlaces.js` | A short topic for the bubble | Keyword topic |
| Describe a character | `utils/figure.js` | Map a sentence onto the allowed figure options | A random figure |

**Models.** Main: **Gemma** (`GEMINI_MODEL`, default `gemma-4-26b-a4b-it`). Backup:
**Gemini Flash Lite** (`GEMINI_BACKUP_MODEL`, default `gemini-flash-lite-latest`). Both are called
through Google's Gemini API (`…/models/<model>:generateContent`) with `temperature: 0` (same input →
same answer). An older DigitalOcean option is used only if no Gemini key is set.

**How the fallback works** (`askJSON`):
1. Gemma (accurate, ~6 s) and the backup (~0.6 s) are asked **at the same time**.
2. If Gemma answers properly within the time limit (**8 s** by default), its answer is used.
3. If Gemma fails, is busy (e.g. `429` rate limit) or runs out of time, the backup's answer is used.
4. If neither gives a usable JSON answer in time, `askJSON` throws and the caller uses its own
   fallback (table above). The app never waits forever on the AI.
5. `pickJson()` pulls the JSON object out of the reply even if the model adds extra words, and
   `expectKey` makes sure the answer has the field we need.

**Prompts** are plain instructions ending with "Reply with JSON only: {...}" and the user text
passed as JSON (`JSON.stringify`) so it can't easily break out of the prompt. Example (moderation):

```text
You moderate posts on a community app where university students find people for activities.
Check the post for hate (attacks on people for who they are), harassment (threats, bullying,
insults aimed at someone), sexual content, and spam (scams, money-making schemes, ads, ...).
Reply with JSON only: {"allowed": true|false, "categories": [], "reason": "short reason"}.
categories uses only: "hate", "harassment", "sexual", "spam".

Post: "<the post text, max 2000 chars>"
```

**Watching it.** Every call is counted per day in `AiStat` (calls, answers per model, 429s,
timeouts, keyword fallbacks per feature). The Admin page's **AI status** card shows these and makes
one tiny test call to prove the key works right now (`GET /api/admin/ai-status`).

---

## 10. Environment variables

Never commit real values. Locally they live in `backend/.env` (copy `backend/.env.example`); on
Render in each service's **Environment** tab (secrets are `sync: false` in `render.yaml`).

| Variable | Service | What it does | Local `.env` | Render |
|---|---|---|---|---|
| `MONGO_URI` | API | Database address; must end in `/groupites?...` | Required | Required (secret) |
| `JWT_SECRET` | API | Signs login tokens and verification-code hashes | Required | **Generated by Render** |
| `PORT` | API | Port to listen on (default 5000) | Optional | Set by Render |
| `CLIENT_ORIGINS` | API | Frontend address(es) allowed to call the API | Leave empty | The frontend's URL |
| `NODE_ENV` | API | `production` makes missing email/AI settings errors | Optional | Production automatically |
| `GEMINI_API_KEY` | API | Google AI Studio key | Recommended | Secret |
| `GEMINI_BASE_URL` | API | `https://generativelanguage.googleapis.com/v1beta` | With the key | In `render.yaml` |
| `GEMINI_MODEL` | API | Main model (default Gemma) | Optional | In `render.yaml` |
| `GEMINI_BACKUP_MODEL` | API | Backup model (default Flash Lite) | Optional | In `render.yaml` |
| `DO_INFERENCE_BASE_URL`, `DO_MODEL`, `DO_MODEL_ACCESS_KEY` | API | Old DigitalOcean AI, only without a Gemini key | Old | Not used |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | API | Picture storage | Optional (else pictures go in the DB) | Secrets |
| `CLOUDINARY_MODERATION` | API | `aws_rek` turns on picture moderation | Optional | Secret / empty |
| `BREVO_API_KEY`, `EMAIL_FROM` | API | Sending verification emails (sender must be verified in Brevo) | Optional (codes printed) | Secrets |
| `ADMIN_EMAILS` | API | Comma-separated admin emails | Optional | Secret |
| `CALENDAR_DISCOVERY` | API | `off` stops automatic calendar finding (the test backend) | Optional | Not set (on) |
| `RENDER` | API | Set by Render; turns on `trust proxy` | — | Automatic |
| `NODE_VERSION` | both | Node 24 on Render | — | In `render.yaml` |
| `VITE_API_URL` | Frontend | The API's address, **baked in at build time** | Leave empty (proxy) | The API's URL |
| `API` | tests | Backend the tests call (default `http://localhost:5000`) | Tests only | — |
| `SOURCE_URI`, `TARGET_URI` | scripts | `scripts/copy-to-atlas.js` | Scripts only | — |
| `LIVE_CALENDARS` | tests | `1` adds live checks against real university calendars | Tests only | — |

---

## 11. Deployment

**Render Blueprint** (`render.yaml`) describes both services. Render › New › Blueprint reads it.

| Service | Type | Build | Start / publish |
|---|---|---|---|
| `groupites-api` | Web Service, Node, **free plan**, region Ohio | `cd backend && npm ci` | `cd backend && node server.js`; health check `/` |
| `groupites` | Static Site (free) | `cd frontend && npm ci && npm run build` | Publishes `frontend/dist`; **rewrite `/*` → `/index.html`** so links like `/cards` load the app |

Both deploy **automatically from the `niki` branch** on every commit (`autoDeployTrigger: commit`).

**The two addresses must know each other:**
- `VITE_API_URL` (frontend) = the API's address. Vite **builds it into the JavaScript**, so after
  changing it the frontend must be redeployed (Clear build cache & deploy).
- `CLIENT_ORIGINS` (API) = the frontend's address, exactly, with no slash at the end. Otherwise
  the API answers `403 ORIGIN_NOT_ALLOWED`.
- Atlas › Network Access must allow `0.0.0.0/0` (Render's free plan has no fixed IP). Brevo's
  "Authorized IPs" must be off for the same reason.

**The free plan sleeps** after 15 idle minutes; the first request then takes ~50 s. We handle it:
- The **loading screen** waits for `/api/health` and explains the wait after 10 s.
- **Reminders catch up** after waking (they look for "due and not sent", not "due in the last 5
  minutes").
- **Campus import** runs a minute after start-up, then daily.
- **AI usage counts** are stored in the database, so they survive restarts.
- The login limiter is in memory, so a restart clears it (acceptable).

**Git remotes.** `origin` = the class repo (`ucmo-cs/f26-groupites`). `deploy` = a private copy
(`nikithakls17-sys/groupites-deploy`). The `niki` branch is pushed to **both**; Render deploys from
the repo its Blueprint was created from.

---

## 12. Testing

**How to run** (from `backend/`; the tests call a running backend):

```bash
npm run seed                          # once: the @seed.test accounts the tests use
BREVO_API_KEY= EMAIL_FROM= CALENDAR_DISCOVERY=off npm start   # terminal 1: no real emails
npm test                              # terminal 2: every scripts/test-*.js
npm test -- moderation                # only tests whose name contains "moderation"
```

`scripts/run-tests.js` runs each test file, prints `PASS`/`FAIL` with the number of checks, and
cleans up (test messages, notifications about deleted test posts). It lets the seed accounts
user1–user4 post during the run and resets them after. **49 test files, about 995 checks.**

**What they cover** (one file per area, e.g.):
- **Accounts and security:** `test-security`, `test-validation` (incl. the `$gt` login),
  `test-verification`, `test-unverify`, `test-socket-auth`, `test-deploy-config`.
- **Posts and moderation:** `test-moderation`, `test-ai-fallback`, `test-ai-status`,
  `test-post-sorting`, `test-leave-closed`.
- **Social:** `test-connections`, `test-group-chat`, `test-chat-history`, `test-dm-history`,
  `test-typing-seen`, `test-socket`.
- **Notifications and plans:** `test-notifications`, `test-notification-panel`,
  `test-notification-badge`, `test-notification-toasts`, `test-reminders`.
- **Campus:** `test-campus-events`, `test-calendar-connect`, `test-calendar-finder` (a fake web,
  no network), `test-university-feed`, `test-my-university`, `test-go-together`.
- **Map and UI:** `test-living-map`, `test-stick-figures`, `test-home-cards`, `test-five-tabs`,
  `test-tour`, `test-about`, `test-feedback`, `test-settings`, `test-appearance`,
  `test-theme-contrast`, `test-brand`, `test-safety`, `test-safety-labels`, `test-safe-pages`,
  `test-interests-page`, `test-search`.
- **Data:** `test-demo-seed`, `test-copy-db`, `test-email-fix`.
- **Code quality:** `test-no-undefined` runs the linter for undefined variables/components.

Tests that need the AI make real calls when a key is set, or replace `ai.askJSON` with a fake
in-process, so results don't depend on the AI being up.

**Linting** (`frontend/.oxlintrc.json`, run with `npm run lint` in `frontend/`): **oxlint** with
`react/rules-of-hooks` (error), `react/only-export-components` (warn), **`no-undef`** and
**`react/jsx-no-undef`** (errors: a leftover variable once crashed the Cards feed; this catches it).

---

## 13. Demo data

`backend/scripts/seed-demo.js`, safe to run on any database (even the live one):

```bash
npm run seed:demo          # add (or replace) the example data
npm run seed:demo:remove   # delete every example account and everything they made
```

- **20 example people** with emails ending `@demo.groupites`: 10 around Warrensburg (campus,
  downtown, Pertle Springs), 3 nearby (Kansas City, Lee's Summit, Sedalia), 3 in Hyderabad, 4
  further away. Each has a stick figure, bio and skills.
- **33 posts** over the next two weeks, including six **Arts & Crafts** posts around UCM from
  different people (crochet circle, pottery night with a photo, need one more for craft night,
  painting meetup, a guitar-for-sketching skill swap, candle-making), and **5 "free right now"**.
- The pottery photo (`scripts/demo-images/`) is stored like any post photo: Cloudinary when its keys
  are set, otherwise in the database.
- Example accounts show an **Example** tag, can't be messaged, joined or connected with, and can't
  log in (random password, never stored).
- It only touches `@demo.groupites` accounts; real accounts are never changed. Running it again
  replaces the old example data.
- To run it against Atlas: `MONGO_URI="<atlas address>" npm run seed:demo` (don't save that in
  `.env` or commit it).

The separate `npm run seed` makes 15 `@seed.test` accounts for development and tests (password
`Password123`; `user13@seed.test` is the verified one).

---

## 14. Run it locally, step by step

1. Install **Node.js 20+** (we use 24) and **git**. Optional: MongoDB locally, or use Atlas.
2. `git clone https://github.com/ucmo-cs/f26-groupites.git && cd f26-groupites && git checkout niki`
3. `cd backend && npm install`, then `cd ../frontend && npm install`.
4. `cp backend/.env.example backend/.env` and fill in at least `MONGO_URI` and `JWT_SECRET`
   (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`).
5. Optional data: `cd backend && npm run seed` (test accounts) and/or `npm run seed:demo`.
6. **Terminal 1:** `cd backend && npm start` → `MongoDB connected: …` and `API running on port 5000`.
7. **Terminal 2:** `cd frontend && npm run dev` → open **http://localhost:5173**.
8. Log in as `user13@seed.test` / `Password123`, or sign up. Without Brevo, verification codes are
   printed in terminal 1.
9. To check the production build: `cd frontend && npm run build && npm run preview`
   (http://localhost:4173; also allowed by the local API).
10. Tests: see [section 12](#12-testing).

---

## 15. Known limits and future ideas

**Limits today:**
- **Render free plan:** the API sleeps after 15 minutes; the first visit takes ~50 s.
- **Atlas free tier:** 512 MB, which is why pictures should go to Cloudinary.
- **No global API rate limiter**; only the specific limits in section 8. The login lockout is kept
  in memory (lost on restart, not shared between server copies).
- **JWT in `localStorage`:** simple, but readable by any script on the page; a token can't be
  cancelled before it expires (7 days) except by changing `JWT_SECRET` (logs everyone out).
- **AI free-tier limits:** heavy use can hit `429` rate limits; we fall back to the backup model,
  then to keywords / pending.
- **No "Make a wish" / AI plan feature** any more (removed in `4f426a2`).
- **"Skill swap" and "need one more"** are ordinary posts, not special types.
- **No push notifications** to the phone when the site is closed (live pop-ups only while open;
  optional reminder emails).
- **Calendar discovery** only checks six common pages and the five systems listed; some
  universities need a pasted link or admin help.
- **One university per student**, verified by email domain only.
- **Tests are scripts against a running server**, not a test framework with mocks for everything.

**Ideas for the future:** push notifications (web push), a real rate limiter (e.g.
express-rate-limit with Redis), refresh tokens in httpOnly cookies, bringing back "Make a wish"
with AI turning a wish into a draft post, group-chat pictures, more calendar systems, a paid
Render plan (no sleep), and an admin view of reports.

---

## 16. Likely professor questions

| Question | Short answer |
|---|---|
| Why MongoDB and not SQL? | Our data is document-shaped (a post carries its location, moderation result and campus event inside it), Mongoose gives schemas and validation, and Atlas has a free hosted tier. Relationships we need (user → posts, post → chat) are simple references. |
| How do you store passwords? | bcrypt hashes with 10 salt rounds; we never store or log the plain password. |
| How does login work? | The server checks the password and returns a JWT with the user's id, valid 7 days. The browser sends it on every request (`Authorization: Bearer`) and in the Socket.io handshake; `middleware/auth.js` verifies it. |
| How do you know someone is a student? | A 6-digit code to an email at a domain in our university list; only its hash is stored; it lasts 10 minutes with 5 tries. Only verified students can post. |
| What stops a fake website using your API? | `utils/allowedOrigins.js` refuses requests whose Origin isn't our frontend (403), CORS allows only that address, and the socket checks it too. |
| What was the injection bug? | A login body `{"email": {"$gt": ""}}` reached the database as a query operator. We strip `$` keys from all input and require a real email string, so it now fails with 400 (`0ef25b5`). |
| What if the AI is down or slow? | Gemma and a fast backup run in parallel with an 8 s limit. If both fail, each feature has a fallback: posts wait as pending (re-checked every 10 min or approved by an admin), skills and events use keywords, characters are random. |
| Which AI model and why? | Gemma (open model, free through Google's API) for accuracy, Gemini Flash Lite as the fast backup. Temperature 0 so answers are consistent. |
| How is real-time done? | Socket.io: each user has a personal room `user:<id>`, each post chat a room `post:<id>`. The server emits `message:new`, `group:message`, `notify`, typing and seen events. |
| How do you protect people's location? | Map points are moved 150–1200 m in a random direction, profiles never show addresses or emails, and blocking hides people both ways. |
| How does the map work without paying? | MapLibre GL (open source) with free OpenFreeMap tiles; Leaflet as the fallback for devices without WebGL. |
| How do reminders work if the server sleeps? | The job runs at start-up and every 5 minutes and sends anything "due and not sent yet", so it catches up after waking. |
| How do campus events get in? | UCM's 25Live iCal feed is imported daily (next 30 days), AI-tagged once per event, shown in the university's time zone. Other universities are found automatically or pasted by students, with admin approval when the feed isn't clearly the university's. |
| How do you test it? | 49 test scripts (~995 checks) run against a live local backend with `npm test`, plus oxlint for undefined variables. |
| How is it deployed? | Render Blueprint: a free Node Web Service for the API and a free Static Site for the frontend, auto-deploying from `niki`. Atlas is the database. |
| What happens if a page crashes? | An error boundary shows a message with Reload instead of a blank page, and after a new release an open tab reloads once to get the new code. |
| Why no React Router? | The app has a small set of pages; `App.jsx` keeps the page in state and syncs the URL itself, which kept things simple. |
| Where are the controllers? | Each route file's handler functions act as controllers; shared logic is in `backend/utils/`. |
| What would you improve next? | Push notifications, a proper rate limiter, httpOnly-cookie tokens, a paid server that doesn't sleep, and bringing back "Make a wish". |
