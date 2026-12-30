import { z } from 'zod';
import { Prisma } from '@prisma/client';
import prisma from '../lib/prisma.js';
import { serializeListing, serializeListingWithReason } from '../lib/serializers.js';
import { resolveBoost } from '../lib/boost.js';
import { spendCredits, InsufficientCreditsError, markFirstApproval } from '../lib/credits.js';
import { PROPERTY_TYPES, OFFER_TYPES, boostPriority, neighborhoodCondition } from '../lib/listingSearch.js';
import { readListingFilters } from '../lib/publicSearch.js';

const createSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(5000).optional().nullable(),
  property_type: z.enum(PROPERTY_TYPES),
  offer_type: z.enum(OFFER_TYPES),
  price: z.coerce.number().positive(),
  city: z.string().trim().min(1),
  area: z.string().trim().optional().nullable(),
  size_sqm: z.coerce.number().positive().optional().nullable(),
  rooms: z.coerce.number().int().nonnegative().optional().nullable(),
  floor: z.coerce.number().int().optional().nullable(),
  images: z.array(z.string().url()).max(10).default([]),
  ad_license_no: z.string().trim().min(1).optional(),
});

const updateSchema = createSchema.partial().extend({ images: z.array(z.string().url()).max(10).optional() });

function formatZodError(err) {
  return err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join(', ');
}

const creditFields = { brokerId: true, firstApprovedAt: true, refundedAt: true };

function refundEligible({ status, moderationStatus, brokerId, credit }) {
  return status === 'active' && moderationStatus === 'rejected' &&
    credit?.brokerId === brokerId && credit.firstApprovedAt === null && credit.refundedAt === null;
}

// Serialize decisions about the next state with all other listing writes.
async function mutateOwnedListing(req, res, mutate) {
  const { id } = req.params;
  const result = await prisma.$transaction(async (tx) => {
    const [listing] = await tx.$queryRaw`
      SELECT id, "brokerId", status, "moderationStatus", "offerType"
      FROM "Listing" WHERE id = ${id} FOR UPDATE`;
    if (!listing || listing.status === 'deleted') return { error: 404, message: 'Listing not found' };
    if (listing.brokerId !== req.user.id) return { error: 403, message: 'You do not own this listing' };
    return mutate(tx, listing);
  });
  if (result.error) return res.status(result.error).json({ success: false, message: result.message });
  res.json({ success: true, ...result });
}

// GET /api/listings — public, with filters.
export async function listListings(req, res, next) {
  try {
    const { city, property_type, offer_type, area, rooms, min_price, max_price, q, sort } =
      readListingFilters(new URL(req.originalUrl, 'http://localhost').searchParams);
    const { broker_id } = req.query;

    const conditions = [Prisma.sql`l."status" = 'active' AND l."moderationStatus" = 'approved' AND b."status" = 'active'`];
    if (city) conditions.push(Prisma.sql`l."city" = ${String(city)}`);
    if (property_type) conditions.push(Prisma.sql`l."propertyType" = ${String(property_type)}`);
    if (offer_type) conditions.push(Prisma.sql`l."offerType" = ${String(offer_type)}`);
    if (broker_id) conditions.push(Prisma.sql`l."brokerId" = ${String(broker_id)}`);
    if (rooms) conditions.push(Prisma.sql`l."rooms" >= ${Number(rooms)}`);
    if (area) conditions.push(neighborhoodCondition(area));
    if (min_price || max_price) {
      if (min_price) conditions.push(Prisma.sql`l."price" >= ${Number(min_price)}`);
      if (max_price) conditions.push(Prisma.sql`l."price" <= ${Number(max_price)}`);
    }
    if (q) {
      const term = String(q);
      const pattern = `%${term}%`;
      conditions.push(Prisma.sql`(l."title" ILIKE ${pattern} OR l."description" ILIKE ${pattern} OR l."area" ILIKE ${pattern})`);
    }

    const requestedOrder =
      sort === 'price_asc' ? Prisma.sql`l."price" ASC` :
      sort === 'price_desc' ? Prisma.sql`l."price" DESC` :
      sort === 'oldest' ? Prisma.sql`l."createdAt" ASC` :
      Prisma.sql`l."createdAt" DESC`;
    // Prisma binds Date as timestamptz; stored timestamps use UTC without a zone.
    const now = new Date();

    // Apply boost tiers in SQL before LIMIT so older active boosts are not
    // excluded by the requested sort's first 100 rows.
    const ranked = await prisma.$queryRaw(Prisma.sql`
      SELECT l."id"
      FROM "Listing" AS l
      INNER JOIN "User" AS b ON b."id" = l."brokerId"
      WHERE ${Prisma.join(conditions, ' AND ')}
      ORDER BY ${boostPriority(now)} DESC, ${requestedOrder}
      LIMIT 100
    `);
    const rankedIds = ranked.map(({ id }) => id);
    const rank = new Map(rankedIds.map((id, index) => [id, index]));
    const rows = await prisma.listing.findMany({
      where: { id: { in: rankedIds } },
      include: { broker: { select: { name: true, phone: req.canViewBrokerPhone === true, status: true } } },
    });

    // Prisma's IN query does not preserve input order; restore the SQL ranking.
    rows.sort((a, b) => rank.get(a.id) - rank.get(b.id));

    res.json({ success: true, listings: rows.map(serializeListing) });
  } catch (err) {
    next(err);
  }
}

const sinceSchema = z.iso.datetime({ offset: true }).pipe(z.coerce.date());

// GET /api/listings/new-count — public listings approved after the last visit.
export async function countNewListings(req, res, next) {
  try {
    const since = sinceSchema.safeParse(req.query.since);
    if (!since.success) {
      return res.status(400).json({ success: false, message: 'since must be a valid ISO timestamp' });
    }

    const count = await prisma.listing.count({
      where: {
        status: 'active',
        moderationStatus: 'approved',
        broker: { status: 'active' },
        approvedAt: { gt: since.data },
      },
    });
    res.json({ success: true, count });
  } catch (err) {
    next(err);
  }
}

// GET /api/listings/:id — public, increments views.
export async function getListing(req, res, next) {
  try {
    const { id } = req.params;
    const row = await prisma.listing.findFirst({
      where: { id, status: { not: 'deleted' }, moderationStatus: 'approved', broker: { status: 'active' } },
      select: { status: true },
    });
    if (!row || row.status === 'deleted') {
      return res.status(404).json({ success: false, message: 'Listing not found' });
    }

    // Atomic increment — safe under concurrent reads.
    const updated = await prisma.listing.update({
      where: { id },
      data: { viewsCount: { increment: 1 } },
      include: { broker: { select: { name: true, phone: req.canViewBrokerPhone === true, status: true } } },
    });

    res.json({ success: true, listing: serializeListing(updated) });
  } catch (err) {
    next(err);
  }
}

// POST /api/listings — broker only.
export async function createListing(req, res, next) {
  try {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: formatZodError(parsed.error) });
    }
    const data = parsed.data;

    // The frontend doesn't ask for ad_license_no — fall back to the broker's stored one.
    const adLicenseNo = data.ad_license_no || req.user.adLicense;
    if (!adLicenseNo) {
      return res.status(400).json({
        success: false,
        message: 'No ad_license_no provided and broker has no license on file',
      });
    }

    // Conditional debit and listing creation commit or roll back together.
    const { created, creditsRemaining } = await prisma.$transaction(async (tx) => {
      const creditsRemaining = await spendCredits(tx, req.user.id, 1);
      const created = await tx.listing.create({
        data: {
          brokerId: req.user.id,
          title: data.title,
          description: data.description ?? null,
          propertyType: data.property_type,
          offerType: data.offer_type,
          price: data.price,
          city: data.city,
          area: data.area ?? null,
          sizeSqm: data.size_sqm ?? null,
          rooms: data.rooms ?? null,
          floor: data.floor ?? null,
          images: JSON.stringify(data.images || []),
          adLicenseNo,
        },
        include: { broker: { select: { id: true, name: true, phone: true, status: true } } },
      });
      await tx.listingCredit.create({ data: { listingId: created.id, brokerId: req.user.id } });
      return { created, creditsRemaining };
    });

    res.status(201).json({
      success: true,
      listing: serializeListingWithReason(created),
      credits_remaining: creditsRemaining,
    });
  } catch (err) {
    if (err instanceof InsufficientCreditsError) {
      return res.status(402).json({ success: false, code: err.code, message: err.message });
    }
    next(err);
  }
}

// PUT /api/listings/:id — owner broker only.
export async function updateListing(req, res, next) {
  try {
    const { id } = req.params;
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: formatZodError(parsed.error) });
    }

    const d = parsed.data;
    await mutateOwnedListing(req, res, async (tx, existing) => {
      const data = {};
      if (d.title !== undefined) data.title = d.title;
      if (d.description !== undefined) data.description = d.description;
      if (d.property_type !== undefined) data.propertyType = d.property_type;
      if (d.offer_type !== undefined) data.offerType = d.offer_type;
      if (d.offer_type && d.offer_type !== existing.offerType && ['sold', 'rented'].includes(existing.status)) data.status = 'active';
      if (d.price !== undefined) data.price = d.price;
      if (d.city !== undefined) data.city = d.city;
      if (d.area !== undefined) data.area = d.area;
      if (d.size_sqm !== undefined) data.sizeSqm = d.size_sqm;
      if (d.rooms !== undefined) data.rooms = d.rooms;
      if (d.floor !== undefined) data.floor = d.floor;
      if (d.images !== undefined) data.images = JSON.stringify(d.images);
      if (d.ad_license_no !== undefined) data.adLicenseNo = d.ad_license_no;
      // Changes must be reviewed again and cannot undo a moderator's hidden state.
      data.moderationStatus = existing.moderationStatus === 'hidden' ? 'hidden' : 'pending';

      const updated = await tx.listing.update({
        where: { id }, data,
        include: { broker: { select: { id: true, name: true, phone: true, status: true } } },
      });
      return { listing: serializeListingWithReason(updated) };
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/listings/mine — includes pending, hidden, sold and rented listings.
export async function listMyListings(req, res, next) {
  try {
    const rows = await prisma.listing.findMany({
      where: { brokerId: req.user.id, status: { not: 'deleted' } },
      orderBy: { createdAt: 'desc' },
      include: { broker: { select: { id: true, name: true, phone: true, status: true } }, credit: { select: creditFields } },
    });
    res.json({ success: true, listings: rows.map((row) => ({ ...serializeListingWithReason(row), refund_eligible: refundEligible(row) })) });
  } catch (error) { next(error); }
}

export async function changeListingStatus(req, res, next) {
  try {
    const parsed = z.object({ status: z.enum(['active', 'sold', 'rented']) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: 'Invalid listing status' });
    await mutateOwnedListing(req, res, async (tx, listing) => {
      if ((parsed.data.status === 'sold' && listing.offerType !== 'sale') || (parsed.data.status === 'rented' && listing.offerType !== 'rent')) {
        return { error: 400, message: 'Status does not match the offer type' };
      }
      const { status } = parsed.data;
      const updated = await tx.listing.update({ where: { id: listing.id }, data: { status } });
      if (status === 'sold' || status === 'rented') await markFirstApproval(tx, listing.id);
      return { listing: serializeListingWithReason(updated) };
    });
  } catch (error) { next(error); }
}

// POST /api/listings/:id/boost — owner broker only.
// Deducts credits and activates the chosen boost. Re-boosting overwrites the
// active boost (featuredUntil resets to now + duration).
const boostSchema = z.object({
  type: z.enum(['top', 'badge', 'premium']),
  duration_days: z.coerce.number().int().optional(),
});

export const boostIneligible = {
  status: 409,
  body: {
    success: false,
    code: 'BOOST_NOT_ELIGIBLE',
    message: 'Boost requires an approved, available listing and an active broker account.',
  },
};

export async function boostListing(req, res, next) {
  try {
    const { id } = req.params;
    const parsed = boostSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: formatZodError(parsed.error) });
    }

    const option = resolveBoost(parsed.data.type, parsed.data.duration_days);
    if (!option) {
      return res.status(400).json({
        success: false,
        message: 'Invalid boost type or duration. Top requires duration_days of 3 or 7.',
      });
    }

    const featuredUntil = new Date(Date.now() + option.durationDays * 24 * 60 * 60 * 1000);

    const result = await prisma.$transaction(async (tx) => {
      // Hold both rows through the debit and boost so neither status can change under us.
      const [listing] = await tx.$queryRaw`
        SELECT l."brokerId", l.status, l."moderationStatus", b.status AS "brokerStatus"
        FROM "User" b JOIN "Listing" l ON l."brokerId" = b.id
        WHERE l.id = ${id}
        FOR UPDATE OF b, l
      `;
      if (!listing || listing.status === 'deleted') {
        return { status: 404, body: { success: false, message: 'Listing not found' } };
      }
      if (listing.brokerId !== req.user.id) {
        return { status: 403, body: { success: false, message: 'You do not own this listing' } };
      }
      if (listing.moderationStatus !== 'approved' || listing.status !== 'active' || listing.brokerStatus !== 'active') {
        return boostIneligible;
      }

      const creditsRemaining = await spendCredits(tx, req.user.id, option.cost);
      const updated = await tx.listing.update({
        where: { id },
        data: {
          isFeatured: true,
          featureType: option.type,
          featuredUntil,
        },
        include: { broker: { select: { id: true, name: true, phone: true, status: true } } },
      });
      return { updated, creditsRemaining };
    });

    if (result.status) return res.status(result.status).json(result.body);
    res.json({
      success: true,
      listing: serializeListingWithReason(result.updated),
      boost: {
        type: option.type,
        duration_days: option.durationDays,
        cost: option.cost,
      },
      credits_remaining: result.creditsRemaining,
    });
  } catch (err) {
    if (err instanceof InsufficientCreditsError) {
      return res.status(402).json({ success: false, code: err.code, message: err.message });
    }
    next(err);
  }
}

// DELETE /api/listings/:id — owner broker only. Soft delete.
export async function deleteListing(req, res, next) {
  try {
    const { id } = req.params;
    await mutateOwnedListing(req, res, async (tx, existing) => {
      const credit = await tx.listingCredit.findUnique({ where: { listingId: id }, select: creditFields });
      const eligible = refundEligible({ ...existing, credit });
      const expected = req.query.expected_refund;
      if (expected !== undefined && expected !== String(eligible)) {
        return { error: 409, message: 'Refund eligibility changed. Please confirm deletion again.' };
      }
      await tx.listing.update({ where: { id }, data: { status: 'deleted' } });
      if (!eligible) return { refund_issued: false };

      // A failed conditional update must also roll back the soft delete.
      await tx.listingCredit.update({
        where: { listingId: id, brokerId: existing.brokerId, firstApprovedAt: null, refundedAt: null },
        data: { refundedAt: new Date() },
      });
      const broker = await tx.user.update({
        where: { id: existing.brokerId },
        data: { listingCredits: { increment: 1 } },
        select: { listingCredits: true },
      });
      return { refund_issued: true, credits_remaining: broker.listingCredits };
    });
  } catch (err) {
    next(err);
  }
}
