# Authentication and upload configuration

Production startup also requires `JWT_SECRET` with at least 32 cryptographically
random characters. Generate it using
`node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`
and store it in your deployment's secret manager or uncommitted server `.env`.
Startup rejects missing, short, whitespace-containing, known placeholder,
repeating-pattern and obviously low-complexity values without printing the secret.
Validation cannot prove randomness: always use a cryptographic generator rather
than inventing a password. Rotating this secret invalidates existing JWTs.

Production startup and `npm run seed` require `ADMIN_EMAIL` and
`ADMIN_PASSWORD`. Use a valid email and a non-placeholder password of 12–72
characters containing uppercase/lowercase letters, a digit and a symbol.
Seed looks up `ADMIN_PHONE` and sets the password only when creating the admin.
`ADMIN_NAME` is optional. Production startup validates the settings. Changing
`ADMIN_PASSWORD` and restarting the API or rerunning seed leaves existing
passwords unchanged. The package provides no built-in command or API to rotate
an existing admin password.

Registration passwords require at least 8 characters. JWT expiration remains
7 days. Login permits at most five failed attempts per IP within 15 minutes;
successful logins do not consume an attempt. Seeker and broker registration
share 10 attempts per IP per 15 minutes. Uploads allow 20 requests and
assistant listing searches allow 60 requests per IP per 15 minutes, counted
separately. Limits reserve in-flight attempts and return HTTP 429 with
`Retry-After`. These counters are process-local and reset on restart.
Multi-instance deployments need a shared limiter store.

All four limiters use `x-real-ip` only when the Vercel platform sets `VERCEL`
to `1` and the header is a valid IPv4 or IPv6 address. Otherwise, including
when the header is missing or invalid, they use `req.ip` (the socket IP).
Express `trust proxy` remains disabled. The limiters ignore `X-Forwarded-For`.
Do not set the Vercel flag yourself. Behind another reverse proxy, visitors
may share the proxy's quota; review the deployment's trusted IP source first.

Files are limited to 5 MB each, at most 10 listing photos per request. Magic
bytes identify JPEG, PNG, GIF, WebP or PDF; the original extension must match the
identified type (.jpeg is accepted for JPEG). Client MIME is not trusted. This is
signature checking, not antivirus scanning or a full file-format decoder.

Only `uploads/public` is exposed as static content. Licenses and receipts live
in `uploads/private` and are downloaded with a Bearer JWT via
`GET /api/uploads/documents/:filename`; only the owner or an active admin can
download. No token is put in a query string. Unclaimed registration licenses are
admin-only. The license upload response includes `upload_token`, which must be
submitted as `license_upload_token` during broker registration. It is a one-time
claim capability; store it only in form state. Receipt references must belong to
the submitting broker. Frontend document downloads attach the Authorization header.

At startup, legacy root upload files are moved into public/private directories
based on database references. Documents take precedence over photo references;
unreferenced/ambiguous files are quarantined privately. Legacy document URLs are
authenticated. Keep the entire uploads tree on persistent storage; optionally set
`UPLOADS_DIR` to an absolute storage path. Do not expose this tree through another
web server or CDN except its public subdirectory.

Startup and hourly cleanup remove unreferenced files older than 24 hours, with
their metadata. Referenced licenses/receipts/photos are retained, including photos
of soft-deleted listings. Database lookup failure aborts cleanup. Registration
claim locks protect files while attaching a license. Back up storage and database
together. Existing browser/CDN caches of formerly public documents must be purged
separately; moving files cannot revoke previously downloaded copies.

Run security regressions with:

    node --experimental-test-module-mocks --test src/security.test.js

Export `TEST_DATABASE_URL` for a separate disposable PostgreSQL database first.
Tests never use the application database; missing test configuration fails fast.

## PostgreSQL configuration and recovery

Use a PostgreSQL database with private environment settings. For Neon, set
`DATABASE_URL` to the pooled endpoint and `DIRECT_URL` to the direct endpoint
for the same database/role, both with TLS (`sslmode=require`). Never put database
credentials in frontend `VITE_` variables, code, logs or version control.
`TEST_DATABASE_URL` must identify a separate disposable database; test fixtures
create and drop random schemas there, including seed regression fixtures.

From a full `server/` installation, run `npx prisma migrate deploy` followed by
`npx prisma generate`. On a fresh production database only, keep demo mode off
and run `npm run seed` once to create the configured admin. Skip seeding on
upgrades. API startup runs neither migrations nor seed.

Use the database hosting provider's backups (e.g. Neon), including its documented
restore procedure and plan retention limits. `npm run backup` and `npm run restore`
are fully disabled for PostgreSQL and exit with an explanatory error. They no
longer copy uploads. Back up the entire uploads tree separately, including private
documents and ownership metadata, on protected durable storage; database provider
backups contain no uploaded files. Stop all application/upload writers and cleanup
jobs while coordinating snapshots or restoring, and verify both data and files
before restarting. Keep a safe previous copy until recovery is verified.

Set `UPLOADS_DIR` to an absolute persistent mounted directory on a durable host.
Startup warnings apply only to local uploads, never to a database file. Confirm
mount durability yourself. On Vercel uploads remain ephemeral in `/tmp/uploads`,
are not shared between instances, and can vanish while PostgreSQL rows persist.
This migration does not add durable uploads. Restrict backup access and practice
a coordinated provider database restore and separate uploads restore.
