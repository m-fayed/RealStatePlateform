# Core workflows

## Upgrading from the PostgreSQL baseline

For a fresh installation, follow the [README](../README.md#fresh-installation).
For an upgrade from the baseline, run these checks from `my-marketplace/server/`
with the intended deployment database configured. Inspect the first status.
Only `20261229000000_listing_credit` should be pending (a pending migration
can give a nonzero exit). Stop for unexpected history, drift or errors.

    npx prisma migrate status
    npx prisma migrate deploy
    npx prisma migrate status
    npx prisma generate

Require an up-to-date second status and successful client generation before
pushing. Drain older writers at cutover so they cannot miss an approval on a
new charge. Do not seed, reset, or backfill. The deployment also regenerates
the client. Listings created by the older version have no charge record.

## Listing moderation

The listing credit migration leaves existing moderation decisions unchanged.
New listings await review. Edits return a listing to pending review, except
hidden listings remain hidden. Approval/rejection/hiding never changes its
sale/rental status. Only approved listings from active brokers appear publicly.
Restoring a broker does not restore rejected/hidden listings.

## Listing APIs (active broker, ownership required)

- `GET /api/listings/mine`: all owned non-deleted listings, including sold,
  rented, pending, rejected and hidden. Public listing filters cannot retrieve these.
- `PUT /api/listings/:id`: existing update endpoint, now connected to the edit
  form. Partial updates preserve omitted images. Editing consumes no credits.
- `PATCH /api/listings/:id/status` with `{ "status": "active|sold|rented" }`.
  Sold applies to sale offers; rented applies to rent offers. Reopening does
  not change moderation approval. Changing the offer type of a closed listing
  reopens it while sending the edit for review.
- `DELETE /api/listings/:id`: only an active, currently rejected listing with
  an unrefunded charge and no prior approval, sale or rental returns one credit.
  Rejection reserves the credit. Resubmission is free but pending deletion
  does not refund. `/mine` returns `refund_eligible`; pass that boolean as
  `?expected_refund=true|false` to cancel a stale confirmation (409). The server
  rechecks eligibility under lock regardless of this optional parameter.
  `/api/credits/transactions` returns separate `refunds` and `transactions`.

## Rollback safeguard

Leave the additive table in place. If old code has served writes after rollout,
it may have approved listings without recording the event. **Before redeploying
the new code**, pause writes, drain all instances, and run the following once
against the affected database. This is a rollback-only safeguard, never part of
normal deployment. The timestamp is a conservative disqualification marker,
not proof of approval. Preserve all known timestamps and completed refunds.

```sql
UPDATE "ListingCredit"
SET "firstApprovedAt" = CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
WHERE "refundedAt" IS NULL AND "firstApprovedAt" IS NULL;
```

Verify the same predicate matches zero rows before redeploying. Resume writes
only when all writers record approvals again. No balance adjustment is needed.

## Administration (active admin only)

- `GET /api/admin/brokers`: broker names, contact details and account statuses.
- `PATCH /api/admin/brokers/:id/suspension` with `{ "suspended": true|false }`:
  active → suspended or suspended → active only. Pending/rejected registrations
  must use registration review; unsuspension cannot bypass it.
- `GET /api/admin/listings`: all non-deleted listings and moderation metadata.
- `PATCH /api/admin/listings/:id/moderation` with
  `{ "action": "approve|reject|hide", "reason": "optional, max 500 characters" }`.

Public listing and broker profile responses include `moderation_status` for
listings. Only the owner and admins receive `moderation_reason` through their
respective endpoints.

Suspended brokers lose access because middleware reloads account status
on every request. Their profile and listings disappear from public endpoints.

## Messaging (conversation participants only)

`GET /api/conversations/:id/messages?limit=50&cursor=<message-id>` returns:

    { "success": true, "messages": [], "has_more": false, "next_cursor": null }

Messages are newest first, with `createdAt DESC, id DESC` ordering so tied
timestamps and new inserts do not cause duplicate/omitted older pages. Limit
defaults to 50, accepts 1–50. Cursor must belong to this conversation. Use
`next_cursor` for older messages. Fetching a page marks only returned incoming
messages read; fetching the inbox does not mark anything read.

`GET /api/conversations` includes `unread_count` per conversation. The inbox
refreshes every five seconds/on focus. Chat displays messages chronologically,
loads older pages without discarding loaded history, and shows read receipts.
Polling catches up across multiple pages after inactivity and pauses in a
hidden tab. Existing conversations remain available for historical messaging;
new conversations require a visible active listing from an active broker.

## Authentication state

AuthContext validates cached login through `GET /api/auth/me` at startup.
Protected content waits for this check and offers retry on network failure.
Credit-consuming/purchasing responses trigger another refresh; focus and a
15-second periodic refresh pick up manual admin credit approvals and suspension.
Out-of-date responses cannot overwrite a newer session or revive logout.

Broker Dashboard uses the same form for creation/editing and always shows
status/moderation controls. AdminPanel adds broker suspension and listing review.

## Verification

    node --test src/workflows.test.js src/security.test.js src/controllers/*.test.js

From the frontend root:

    npm run lint
    npm run build
