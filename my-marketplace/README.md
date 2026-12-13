# عقاري — Egyptian real estate marketplace

Arabic RTL marketplace for seekers and manually reviewed brokers. The current
implementation uses React 19, Vite 8, Tailwind CSS 4 and Axios; an Express REST
API with Zod validation, bcrypt/JWT authentication; and **SQLite through Prisma 6**.

This is a tested development baseline, not a production-readiness certification.
Card/Fawry have no real payment gateway. OTP, password recovery, notifications,
government license verification, reviews and favorites are not implemented.

## Requirements and setup

Use Node.js **22.14+** (Node 22 is used in CI) and npm. Tests use Node's built-in
SQLite API. Install both applications; the server lint command shares ESLint
packages installed at the frontend root, with its own Node-only configuration.

From `my-marketplace/`:

```sh
npm ci
npm ci --prefix server
```

Copy `.env.example` to `.env` and `server/.env.example` to `server/.env`. Do not
overwrite an existing configuration. Set a long random `JWT_SECRET` on the server.

| Variable | Purpose/default |
| --- | --- |
| `VITE_API_URL` | Frontend API URL: `http://localhost:5002/api` |
| `DEMO_MODE` | Server seed flag for shared visitor accounts on a fresh demo database. Defaults to off. |
| `VITE_DEMO_MODE` | Frontend build flag for the demo login buttons. Defaults to off. |
| `PORT` | API listener: `5002` |
| `DATABASE_URL` | `file:./dev.db`, relative to the Prisma schema directory |
| `CORS_ORIGIN` | Allowed frontend origins, comma-separated; default `http://localhost:5173` |
| `JWT_SECRET` | Required JWT signing secret; never commit it |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Required by seed and production startup |
| `ADMIN_PHONE` | Seeded admin's phone login; default `+201000000000` |
| `ADMIN_NAME` | Optional admin display name |
| `VODAFONE_CASH_WALLET` | Optional Vodafone Cash wallet number for manual transfers; set in hosting environment settings, never in code |
| `INSTAPAY_ACCOUNT` | Optional InstaPay account identifier for manual transfers; set in hosting environment settings, never in code |
| `NODE_ENV`, `ENABLE_MOCK_PAYMENTS` | Mock payments require exactly `development` and `true` together |
| `UPLOADS_DIR` | Optional absolute persistent upload directory; default `server/uploads` |

Admin passwords must have 12–72 characters, uppercase/lowercase, a digit and a
symbol; placeholder passwords are rejected. Account registration requires 8–72
characters. Login remains phone/password based; JWTs expire after seven days.

Initialize the database from `server/`:

```sh
npx prisma generate
npx prisma migrate deploy
# Configure ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_PHONE first:
npm run seed
```

Seed creates the admin matching `ADMIN_PHONE` only if that phone does not exist;
existing accounts and passwords are preserved. If the listings table is empty,
it creates three approved, active demo listings using an active broker, or creates
a demo broker if none exists. It never deletes existing data.

Run in two terminals, both initially at `my-marketplace/`:

```sh
# Terminal 1: API at http://localhost:5002
npm run dev --prefix server

# Terminal 2: Vite frontend, normally http://localhost:5173
npm run dev
```

If Vite chooses a different port, update `CORS_ORIGIN` and restart the API.
`GET http://localhost:5002/api/health` checks the HTTP server, not database readiness.

## Implemented workflows

- Public search/filtering, property details, galleries and broker profiles.
- The new listings badge uses `GET /api/listings/new-count?since=<ISO timestamp>`.
  This public endpoint returns `{ success: true, count }` for active listings from
  active brokers approved strictly after `since`. Missing or invalid timestamps return HTTP 400.
- Seeker registration; broker license upload and admin registration review.
- Broker listing creation/editing/deletion, active/sold/rented status controls.
- Separate listing moderation: pending/approved/rejected/hidden. Edits require
  review again; hidden listings cannot be republished by changing their sale status.
- Admin broker suspension/restoration, listing review and credit-request review.
- Credits: creation costs one; boosts consume configured credits atomically with
  the listing write. Insufficient funds return HTTP 402 without overspending.
- Manual Vodafone Cash and InstaPay requests are available when their account
  values are configured in hosting environment settings, never in code. Brokers
  transfer the package amount, submit the sender identifier and optional receipt,
  then an admin approves the request to add credits or rejects it without adding
  credits. Card/Fawry are development mocks only; production rejects them with
  403 and zero credits.
- Participant-only chat, newest-first cursor pages of up to 50, read receipts and
  unread counts. Delivery uses polling, not WebSockets.
- Public listing photos and private owner/admin-only licenses/receipts. Magic-byte
  and extension checks, upload limits and orphan cleanup are implemented.
- Auth state refresh on startup, credit mutations, focus and every 15 seconds.

## Architecture

`src/pages` → `src/services` (Axios/Bearer JWT) → `server/src/routes` → middleware
and controllers → Prisma → SQLite. Serializers translate database camelCase to
API snake_case. Files live on disk, while their URLs are stored in SQLite.

```text
realEstate/
  .github/workflows/ci.yml
  API_DOCUMENTATION.md
  DATABASE_SCHEMA.md
  my-marketplace/
    src/                    React pages, components, auth context, API services
    tests/                  React render and production-build smoke tests
    eslint.config.js        Browser/React source and Node tooling scopes
    server/
      src/                  Express routes, middleware, controllers and tests
      prisma/               SQLite schema, migrations and explicit admin seed
      uploads/public/       Public photos
      uploads/private/      Protected documents and ownership metadata
      eslint.config.js      Node-only rules
```

## Release checks

From `my-marketplace/`:

```sh
npm run lint
npm test
npm run lint --prefix server
npm test --prefix server
npm run build
```

Frontend tests render real React components for login, listing editing and role
guards, then build to a disposable temporary directory. They are smoke tests,
not full browser end-to-end tests. API tests use isolated temporary SQLite files,
apply every migration and send HTTP requests to ephemeral local ports. They do
not seed or modify the development database. Node may print its SQLite experimental
warning; Vite may report a non-fatal bundle-size warning.

GitHub Actions runs both lint commands and both test suites on pushes and pull
requests. Passing local tests does not mean the hosted workflow has already run.

## Demo Deployment

1. Import the Git repository into one free Vercel project. Set Root Directory to
   `my-marketplace`, framework preset to **Vite**, Node.js version to **22.x**,
   build command to `npm run build`, and output directory to `dist`.
2. Set the Vercel environment variables `DATABASE_URL=file:/tmp/demo.db`,
   `NODE_ENV=production`, `ENABLE_MOCK_PAYMENTS=false`, `DEMO_MODE=true`,
   `VITE_DEMO_MODE=true`, `JWT_SECRET`,
   `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PHONE`, and `ADMIN_PASSWORD`.
   Use a cryptographically random JWT secret of at least 32 characters and a valid
   admin email. The admin password must be 12–72 characters with uppercase and
   lowercase letters, a digit and a symbol; placeholder passwords are rejected.
   Leave `VITE_API_URL` unset: the deployed frontend uses same-origin `/api`.
   `CORS_ORIGIN` is not needed for same-origin requests. Leave `UPLOADS_DIR` unset
   to use `/tmp/uploads` in the function. Do not expose server secrets through
   variables prefixed with `VITE_`.
3. Deploy. `vercel.json` installs both applications' dependencies and generates
   the Prisma client, including the Vercel engine. It forwards `/api/*` and
   `/uploads/*` to `api/index.js` and falls back to `/index.html` for BrowserRouter.
   On the first API request per function instance, the adapter validates startup
   credentials, runs migrations and seed once, initializes uploads and cleans
   orphan files before serving Express requests. Setup failures return plain HTTP
   500 responses. Open the Vercel site and verify the listings and admin login.

Local development is unchanged: run `npm run dev` from `my-marketplace/` and
`server/` in separate terminals. On localhost, the frontend still defaults to
`http://localhost:5002/api`.

Demo admin login uses the phone in `ADMIN_PHONE` and password in `ADMIN_PASSWORD`;
the account's name and email come from `ADMIN_NAME` and `ADMIN_EMAIL`. These
credentials apply when the account is first created; rerunning seed preserves an
existing account, including its password.

When the listings table is empty, seed creates these approved, active examples
(prices in EGP; rent is monthly), using bundled demo photos from `public/demo`
(see [public/demo/CREDITS.md](public/demo/CREDITS.md)):

| Title | Price | City | Area |
| --- | ---: | --- | --- |
| شقة للبيع في التجمع الخامس | 4,500,000 | القاهرة | التجمع الخامس |
| شقة للإيجار في سموحة | 18,000 | الإسكندرية | سموحة |
| فيلا للبيع في الشيخ زايد | 12,500,000 | الجيزة | الشيخ زايد |

On the disposable demo, visitors can choose a role on the login page to fill the
form, then press **تسجيل الدخول**. Newly registered accounts are temporary and
can disappear when a request reaches another instance. The shared accounts have
the same IDs and credentials on each fresh instance.

| Demo role | Phone | Password |
| --- | --- | --- |
| Seeker | `+200000000002` | `demo1234` |
| Broker | `+200000000000` | `demo1234` |

Only the literal value `true` enables either flag. Never enable either flag in
production. When the seed creates the demo broker with `DEMO_MODE=true`, it grants
10 listing credits, creates the seeker and adds a conversation on the first
apartment with one unread message for each participant. With demo mode off, the
new demo broker receives a random password and zero credits. Seed preserves
existing accounts and skips the shared logins when it reuses an active broker.
For the buttons to appear, set `VITE_DEMO_MODE=true` before building the frontend.

**Free-tier limits:** cold starts take a few seconds while migrations and seed
run. SQLite data and uploads live in `/tmp` and reset when the function instance
is recycled; the database is migrated and reseeded automatically on the next cold
start. Each instance has its own isolated database and uploads, so concurrent
instances do not share changes or uploaded files. There is no hourly cleanup job
in the function; orphan cleanup runs during initialization. Requests are subject
to Vercel's function duration and payload limits. This is a disposable demo only,
not suitable for production data.

## Deployment limits

### Durable SQLite storage and recovery

Set `DATABASE_URL` to an absolute SQLite file on a persistent mounted volume
(for example `file:/var/lib/marketplace/pilot.db` or
`file:D:/marketplace-data/pilot.db`) and `UPLOADS_DIR` to an absolute directory
on that volume (`/var/lib/marketplace/uploads` or `D:/marketplace-data/uploads`).
Relative SQLite paths resolve from `server/prisma`; the development defaults
are checkout-local and are not suitable for durable deployment. Startup prints
`[STORAGE WARNING]` for checkout-local or known temporary/cache locations.
This is a path heuristic: it cannot establish whether a host/container volume
survives replacement. Verify the mount's persistence with your host.

Run these commands from the project root with Node 22.14+. **Stop the API,
cleanup jobs and every other database/upload writer first**, and keep them
stopped until backup or restore finishes. `--offline` acknowledges that
requirement; the commands cannot stop external writers for you. A SQLite
`VACUUM INTO` snapshot includes committed WAL data, while an offline window
keeps that snapshot consistent with uploaded files and private metadata.

```sh
npm run backup --prefix server -- D:/marketplace-backups --offline
# Use the exact timestamped folder printed by backup:
npm run restore --prefix server -- D:/marketplace-backups/<timestamp-uuid> --offline
```

In Windows PowerShell, use `npm.cmd` in place of `npm` for these commands so
the PowerShell npm shim preserves `--offline` and the argument separator.

Choose a backup root outside both the live database path and uploads tree,
on separate durable storage outside the checkout. Every backup creates a unique
timestamped folder containing `database.sqlite`, `uploads/` and a SHA-256
manifest; incomplete backups retain no published snapshot. Copy completed
snapshots to another device/service, protect access (they include private
documents and account data), and apply your own retention policy.

Restore reads the current `server/.env`/environment, so it can recover to a new
host and different absolute paths. It validates checksums and SQLite integrity
before writing and refuses existing database files, SQLite sidecars or uploads.
Move any existing database, `-wal`, `-shm`, `-journal` files and entire uploads
directory to a safe holding location first; do not discard your only copy.
For an empty/new host, just provision the durable parent directories and set
the environment. After restore succeeds, restart the API with the same storage
configuration and verify its data and files. If a restore is interrupted, move
its partial live output aside before retrying. Restore does not migrate schemas;
use the application version matching the backup, then follow normal migrations.

`npm test --prefix server` includes a real CLI recovery drill: create SQLite
rows and public/private files, back up, delete live storage, restore and verify
the recovered bytes and rows. It also tests overwrite and corruption rejection.

Use persistent storage and back up SQLite and uploads together. Rate limits are
process-local (five failed logins and twenty uploads per IP per fifteen minutes);
multiple instances need a shared limiter. Configure trusted reverse proxies
deliberately. Files older than 24 hours are removed only when unreferenced.
Legacy uploads are classified before startup; ambiguous files become private.

Before a public deployment, review session storage (`localStorage`), token
revocation/recovery, central error sanitization, monitoring, backups, file scanning,
real payment integration, legal pages and browser/accessibility coverage.

See [API reference](../API_DOCUMENTATION.md), [database schema](../DATABASE_SCHEMA.md),
[security configuration](server/SECURITY.md) and [workflow behavior](server/WORKFLOWS.md).
