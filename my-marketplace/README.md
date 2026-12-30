# عقاري — Egyptian real estate marketplace

English and Arabic marketplace for seekers and manually reviewed brokers. The current
implementation uses React 19, Vite 8, Tailwind CSS 4 and Axios; an Express REST
API with Zod validation, bcrypt/JWT authentication; and **PostgreSQL through Prisma 6**.

This is a tested development baseline, not a production-readiness certification.
Card/Fawry have no real payment gateway. OTP, password recovery, notifications,
government license verification, reviews and favorites are not implemented.

## Languages

New visitors start in English. Use **العربية** in the Navbar to switch to Arabic,
or **EN** to switch back. The switch is beside the theme toggle on desktop and in
the mobile menu. It updates immediately without reloading and saves the choice in
`localStorage` under `aqari-lang`. Invalid or unavailable saved choices fall back
to English. The head script applies the saved language and direction before paint,
alongside the existing theme initialization. Arabic uses RTL and `ar-EG`; English
uses LTR and `en-US` for numbers, currency, dates and times.

UI copy lives in `src/i18n/dictionaries.js`, which exports matching `en` and `ar`
dictionaries. Components use `useLanguage().t(key, values)`. User listing content,
names and messages are shown as stored. City options retain existing API values
while displaying translated labels. The shared API client sends `Accept-Language`;
the server localizes human-readable response messages and defaults to English.
Server message translations are shared through `server/src/lib/message-dictionaries.js`;
request negotiation and dynamic messages live in `server/src/lib/language.js`.

To add a language, add a dictionary with every existing key and matching interpolation
placeholders, register it and its locale/direction in `src/i18n/language.js`, then
update the provider, switcher labels and inline head initializer to recognize it.
Add server message translations and negotiation support for the same language.
Extend the key-parity, persistence, direction and locale tests, and check every
page at desktop and mobile widths in both themes. Run `npm test`, `npm run build`
and `npm run lint`. Seed text is English for new empty demos; re-seeding preserves
existing content and accounts.

## Aqari Assistant

The built-in assistant works out of the box once the marketplace is running.
It uses rules in the browser and the existing marketplace API. No AI key,
external chatbot service, extra setup or per-message fee is required. Normal
hosting and database costs still apply.

Open the floating panel on desktop or the full-screen sheet on mobile. The
assistant is separate from person-to-person chat and is hidden on inbox,
chat, authentication and admin screens.

- **Find a property.** Use the guided buttons or type in English, Arabic or a
  mix of both. Try “2-bedroom apartment for rent in Zamalek” or
  “عايز شقة للبيع في المعادي لحد مليون ونص”. The parser recognizes Western and
  Arabic-Indic digits, common number words and fractions such as مليون ونص
  (EGP 1,500,000). Filters include sale or rent, property type, city or
  neighborhood, room count and minimum/maximum price in EGP.
- **Refine a search.** The assistant asks for a missing offer type or location
  rather than guessing. If it cannot interpret a budget, enter a clearer amount
  or choose to search without a price. Not every phrase or neighborhood is
  recognized. Check the filter chips and correct them with a short reply.
- **Get help.** Built-in FAQs cover broker registration and licensing,
  publishing, review, editing, credits, boosts and how to contact a broker.
  The assistant cannot inspect an account, call anyone, publish or edit a
  listing. It points to the listing form instead of generating descriptions.

The browser removes recognized Egyptian mobile numbers from visitor text
before display and parsing. It sends search filters, not the chat transcript,
to the read-only `GET /api/assistant/listings` endpoint. Closing and reopening
keeps the conversation while the widget is mounted. Assistant history is not
saved in browser storage.

The assistant never invents listings or prices. It shows only active, approved
listings from active brokers, ordered by boost priority and then newest first.
Each result contains only the listing ID for its link, property and offer types,
price, city, area, rooms, size and first photo URL if available. It excludes
titles, descriptions, broker details and private documents. A failed search
offers a retry instead of reporting that no listings matched.

## Requirements and setup

Use Node.js **22.14+**, npm and PostgreSQL (local or Neon).
Install both applications; the server lint command shares ESLint
packages installed at the frontend root, with its own Node-only configuration.

From `my-marketplace/`:

```sh
npm ci
npm ci --prefix server
```

Copy `.env.example` to `.env` and `server/.env.example` to `server/.env`. Do not
overwrite an existing configuration. Set a long random `JWT_SECRET` on the server.

### Frontend build-time variables

Set these before building the frontend. Their values are public in the browser.
Rebuild after changing them and keep secrets out of all `VITE_` variables.

| Variable | Purpose/default |
| --- | --- |
| `VITE_API_URL` | API base URL. Defaults to `http://localhost:5002/api` on localhost and `/api` on deployed sites. |
| `VITE_CONTACT_EMAIL` | Public support address on the Contact page. Defaults to `support@example.com`. |
| `VITE_DEMO_MODE` | Only `true` shows demo login buttons. The demo payment option also requires the server to offer it. |

### Server-only variables

Configure these for the API, Prisma, seed or server tests as applicable.

| Variable | Purpose/default |
| --- | --- |
| `DEMO_MODE` | Only `true` enables demo seeding and instant demo payments through the API. Keep it off in production. |
| `PORT` | API listener: `5002` |
| `DATABASE_URL` | Required PostgreSQL application URL; use Neon's pooled endpoint with TLS |
| `DIRECT_URL` | Required direct PostgreSQL endpoint for Prisma migration tooling, with TLS |
| `TEST_DATABASE_URL` | Separate disposable PostgreSQL database for tests; direct endpoint and CREATE SCHEMA permission |
| `CORS_ORIGIN` | Allowed frontend origins, comma-separated; default `http://localhost:5173` |
| `JWT_SECRET` | Required JWT signing secret; never commit it |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Required by seed and production startup |
| `ADMIN_PHONE` | Seeded admin's phone login; default `+201000000000` |
| `ADMIN_NAME` | Optional admin display name |
| `VODAFONE_CASH_WALLET` | Optional Vodafone Cash wallet number for manual transfers; set in hosting environment settings, never in code |
| `INSTAPAY_ACCOUNT` | Optional InstaPay account identifier for manual transfers; set in hosting environment settings, never in code |
| `NODE_ENV`, `ENABLE_MOCK_PAYMENTS` | Mock payments require exactly `development` and `true` together |
| `UPLOADS_DIR` | Optional absolute persistent upload directory; default `server/uploads` |
| `CLOUDINARY_CLOUD_NAME` | Optional server-only Cloudinary cloud name; new listing photos and private documents use Cloudinary only when all three Cloudinary variables are set |
| `CLOUDINARY_API_KEY` | Optional server-only Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Optional server-only Cloudinary API secret; never commit or expose it through `VITE_` variables |

Local disk is the fallback when Cloudinary is not fully configured. To enable
Cloudinary for new listing photos and private broker licenses/payment receipts,
get the cloud name, API key and API secret from **Cloudinary Console → Settings →
API Keys** and set all three variables in the server's private hosting environment.
With all three set, validated listing photos use Cloudinary HTTPS URLs and private
documents use authenticated Cloudinary storage. Private document downloads still
go through the API and remain limited to the owning broker or an admin; Cloudinary
assets are not exposed as public document URLs. If any value is missing or empty,
new uploads use local disk. A configured Cloudinary failure returns an error rather
than silently switching to disk. No SDK or new dependency is required.

Existing local image URLs and bundled `/demo/` photos continue working unchanged;
enabling Cloudinary does not migrate existing files. Keep `UPLOADS_DIR` on durable
storage when using local-disk fallback for licenses and receipts.

Signatures, extensions and Multer file/count/size limits are checked before any
remote upload. Failed batches attempt to delete completed and uncertain remote
uploads. Cleanup journals under `UPLOADS_DIR/cloudinary` contain public asset IDs,
cloud names and URLs, never API credentials. Existing cleanup scheduling also
removes unreferenced Cloudinary photos after the 24-hour grace period, rechecking
database references before deletion. Cleanup skips journals for a different cloud
or when configuration is incomplete, and retains failed deletion records for a
later retry. Preserve these journals on durable storage: losing them (for example
on Vercel instance recycling) prevents automatic cleanup of those remote orphans.
Database lookup failures abort cleanup without deleting assets.

Admin passwords must have 12–72 characters, uppercase/lowercase, a digit and a
symbol; placeholder passwords are rejected. Account registration requires 8–72
characters. Login remains phone/password based; JWTs expire after seven days.

### Database setup

For Neon, copy the pooled endpoint into `DATABASE_URL` and its direct endpoint into `DIRECT_URL`,
using the same database and role, with `sslmode=require`. Keep both values in
private environment settings. URL-encode special characters in credentials.
For local PostgreSQL, both variables may use the same direct endpoint.

Run the steps for your installation manually from `server/` with development
dependencies installed. API startup does not run migrations or seed the database.
Keep `DEMO_MODE` and `VITE_DEMO_MODE` unset or `false` in production.

#### Fresh installation

Start with an empty PostgreSQL database and both demo flags off. Set
`ADMIN_EMAIL`, `ADMIN_PASSWORD` and the intended `ADMIN_PHONE`. Apply both
migrations (`20261215000000_postgresql_baseline` and `20261229000000_listing_credit`),
generate the Prisma client, then seed the configured admin once.

```sh
npx prisma migrate deploy
npx prisma generate
npm run seed
```

#### Upgrading an existing installation

For an existing PostgreSQL installation with this project's migration history,
apply only outstanding migrations and regenerate the client. These steps preserve
existing accounts and passwords. Skip the seed step.

```sh
npx prisma migrate deploy
npx prisma generate
```

The baseline does not import data or migration history from another database.

### Local development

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

- Search by keyword, city, neighborhood, property type, sale or rent, minimum
  rooms and price range. Sort by date or price within each boost tier. Share the
  page URL to reopen the same filters and sort order.
- Property details, galleries and broker profiles are public. Only logged-in
  users with active accounts can see broker phone numbers. Broker email
  addresses and license images are never public.
- The new listings badge uses `GET /api/listings/new-count?since=<ISO timestamp>`.
  This public endpoint returns `{ success: true, count }` for active listings from
  active brokers approved strictly after `since`. Missing or invalid timestamps return HTTP 400.
- Seeker registration; broker license upload and admin registration review.
- Approved brokers receive 3 free welcome credits exactly once. Newly approved
  brokers receive the grant on approval; existing approved brokers receive it on
  login/account refresh if they have not already received it.
- Broker listing creation/editing/deletion, active/sold/rented status controls.
- Separate listing moderation: pending/approved/rejected/hidden. Edits require
  review again; hidden listings cannot be republished by changing their sale status.
  The broker dashboard shows only the owner's listings, with each moderation
  status and any reason for rejection or hiding. Only the owner and admins can
  see the reason.
- Admin broker suspension/restoration, listing review and credit-request review.
- Mobile layout uses a compact home hero and a collapsible listings filter.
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

### Listing credits and refunds

Creating a listing costs one credit. Rejection alone gives no refund. Deleting
an active, currently rejected listing returns one credit only if the owner has
an unrefunded charge for it and it was never approved, sold or rented. Editing
and resubmitting is free. Deleting during review gives no refund.

### Listing boosts

Only an active broker can boost their own approved, active listing. Ineligible
requests cost nothing. The charge and listing update succeed or fail together.
Insufficient credits for creation or a boost return HTTP 402.

| Boost | Credits | Duration |
| --- | ---: | ---: |
| Top of search | 30 | 3 days |
| Top of search | 60 | 7 days |
| Featured badge | 20 | 7 days |
| Premium | 80 | 7 days |

Boost prices are hardcoded. To change them, update the backend charges in
`server/src/lib/boost.js`, the frontend options in `src/components/BoostModal.jsx`
and both languages of the chatbot FAQ in `src/chatbot/faq.js`.

## Architecture

`src/pages` → `src/services` (Axios/Bearer JWT) → `server/src/routes` → middleware
and controllers → Prisma → PostgreSQL. Serializers translate database camelCase to
API snake_case. Files use local disk unless all Cloudinary settings are configured;
then new listing photos and private documents use Cloudinary. Private documents
are delivered only through authenticated, owner/admin-checked API routes.

```text
my-marketplace/
  src/                    React pages, components, auth context, API services
  tests/                  React render and production-build smoke tests
  eslint.config.js        Browser/React source and Node tooling scopes
  server/
    src/                  Express routes, middleware, controllers and tests
    prisma/               PostgreSQL schema, migrations and explicit admin seed
    uploads/public/       Public photos (runtime directory)
    uploads/private/      Protected documents (runtime directory)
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
not full browser end-to-end tests. Export `TEST_DATABASE_URL` in the shell before
running server tests; it must point to a separate disposable PostgreSQL database,
preferably through a direct endpoint, with permission to create/drop schemas.
Tests fail immediately if it is absent. Each database fixture creates a random
schema, applies baseline DDL there and drops that schema on cleanup. Application
clients and seed subprocesses receive explicitly injected test clients; tests do
not set or use `DATABASE_URL`. An interrupted process can leave `aqari_test_*`
schemas in the disposable database; remove only those schemas after checking
that no test process is running. The test command enables Node's experimental
module mocks to inject clients without changing production database/auth logic.
Vite may report a non-fatal bundle-size warning.

## Public Demo Only — Never Enable on a Buyer Production Deployment

1. Import the Git repository into one free Vercel project. Set Root Directory to
   `my-marketplace`, framework preset to **Vite**, Node.js version to **22.x**,
   build command to `npm run build`, and output directory to `dist`.
2. Use an isolated demo database. `DEMO_MODE=true` enables instant demo payments
   through the API even if the frontend hides them. Build with `VITE_DEMO_MODE=true`
   to show demo login controls and the server's demo payment option.
   Set the Vercel environment variables `DATABASE_URL` (Neon pooled endpoint),
   `DIRECT_URL` (Neon direct endpoint),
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
3. From `server/`, run `npx prisma migrate deploy` and `npx prisma generate`
   with the demo database configured. Set `DEMO_MODE=true` in the seed environment
   and run `npm run seed` with the demo admin settings.
   **Never seed a production database with this flag. Turning it off later
   leaves shared demo accounts and their passwords in place.**
   `TEST_DATABASE_URL` belongs only in a local/CI test environment and must point
   to a different disposable database; it is not needed by the hosted API.
4. Deploy. `vercel.json` installs both applications' dependencies and generates
   the Prisma client, including the Vercel engine. It forwards `/api/*` and
   `/uploads/*` to `api/index.js` and falls back to `/index.html` for BrowserRouter.
   On the first API request per function instance, the adapter validates startup
   credentials, requires `DATABASE_URL`, initializes uploads and cleans
   orphan files before serving Express requests. Setup failures return plain HTTP
   500 responses. Open the Vercel site and verify the listings and admin login.

Local development is unchanged: run `npm run dev` from `my-marketplace/` and
`server/` in separate terminals. On localhost, the frontend still defaults to
`http://localhost:5002/api`.

Demo admin login uses the phone in `ADMIN_PHONE` and password in `ADMIN_PASSWORD`;
the account's name and email come from `ADMIN_NAME` and `ADMIN_EMAIL`. These
credentials apply when the account is first created; rerunning seed preserves an
existing account, including its password.

With `DEMO_MODE=true` and an empty listings table, seed creates a pending broker,
one pending listing and these three approved, active examples
(prices in EGP; rent is monthly), using bundled demo photos from `public/demo`
(see [public/demo/CREDITS.md](public/demo/CREDITS.md)):

| Title | Price | City | Area |
| --- | ---: | --- | --- |
| Apartment for sale in Fifth Settlement | 4,500,000 | Cairo | Fifth Settlement |
| Apartment for rent in Smouha | 18,000 | Alexandria | Smouha |
| Villa for sale in Sheikh Zayed | 12,500,000 | Giza | Sheikh Zayed |

On the disposable demo, visitors can choose a role on the login page to fill the
form, then press **Log in** (or **تسجيل الدخول** in Arabic). Newly registered accounts persist in the shared
PostgreSQL database across function instances. Shared demo accounts keep the
fixed IDs preserved by the seed.

| Demo role | Phone | Password |
| --- | --- | --- |
| Seeker | `+200000000002` | `demo1234` |
| Broker | `+200000000000` | `demo1234` |

Only the literal value `true` enables either flag. Never enable either flag in
production. When the seed creates the demo broker with `DEMO_MODE=true`, it grants
10 listing credits, creates the seeker and adds a conversation on the first
apartment with one unread message for each participant. Seed preserves existing
accounts and skips the shared logins when it reuses an active broker.
For the buttons to appear, set `VITE_DEMO_MODE=true` before building the frontend.

**Free-tier limits:** PostgreSQL data is shared across instances and survives
function recycling. Neon may suspend idle compute, adding connection latency.
Local uploads live in `/tmp/uploads` on Vercel: they are ephemeral, can disappear
when an instance is recycled, and are not shared across instances. Database rows
may therefore reference missing uploaded files. Bundled demo photos remain
available as static assets. There is no hourly cleanup job in the function;
orphan cleanup runs during initialization. Vercel duration and payload limits
still apply. When all Cloudinary variables are configured, new listing photos and
private licenses/receipts use Cloudinary. Without that complete configuration,
private documents fall back to local disk and need durable host storage. Cloudinary
cleanup journals in `/tmp/uploads/cloudinary` are also ephemeral on Vercel.

## Deployment limits

### PostgreSQL backups and uploads recovery

Use the PostgreSQL hosting provider's backups (for example Neon's restore/branch
facilities) and verify the retention, access controls and recovery options of your
plan. Database backups do not include uploaded files. The `npm run backup` and
`npm run restore` commands are disabled with a nonzero exit and an explanatory
message. Their former combined database/uploads snapshot cannot provide a
PostgreSQL backup, so the entire command is disabled rather than silently
producing an incomplete snapshot. They no longer copy uploads.

On a host with durable local uploads, set `UPLOADS_DIR` to an absolute persistent
mount path. Separately copy and back up the entire uploads directory, including
public photos, private documents and ownership metadata, to protected durable
storage. Stop the API, cleanup jobs and all other writers during coordinated
backup or restore. Coordinate the provider's database restore point with the
uploads snapshot; restart only after both are restored and verified. Vercel's
temporary upload directory provides no durable backup guarantee.

Startup warns about checkout-local and recognizable temporary upload paths;
it does not treat the PostgreSQL database as a local file or print its URL.
Warnings cannot prove mount durability. Verify your host's persistence and
practice a provider-assisted recovery with a separate uploads restore.

Each process allows 10 registration attempts per IP per 15 minutes, shared by
seeker and broker registration. Separate limits per IP in the same period allow
5 failed logins, 20 uploads and 60 assistant searches. Multiple instances need a shared
limiter. Only on Vercel do the limiters use a validated `x-real-ip` header;
otherwise they use the socket IP. See [security configuration](server/SECURITY.md)
before deploying behind another proxy.

Files older than 24 hours are removed only when unreferenced.
Legacy uploads are classified before startup; ambiguous files become private.

Before a public deployment, review session storage (`localStorage`), token
revocation/recovery, central error sanitization, monitoring, backups, file scanning,
real payment integration, legal pages and browser/accessibility coverage.

See [security configuration](server/SECURITY.md) and
[workflow behavior](server/WORKFLOWS.md). The Prisma schema and migrations are in
`server/prisma/`.
