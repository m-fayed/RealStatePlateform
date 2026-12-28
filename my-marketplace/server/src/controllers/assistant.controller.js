import { Prisma } from '@prisma/client';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { OFFER_TYPES, PROPERTY_TYPES, boostPriority } from '../lib/listingSearch.js';
import { parseImages } from '../lib/serializers.js';

const text = z.string().trim().min(1).max(200).regex(/^[^\p{Cc}\ufffd]+$/u);
const integer = z.string().regex(/^\d+$/).transform(Number);
const price = z.string().regex(/^\d+(?:\.\d+)?$/).transform(Number).pipe(z.number().nonnegative());
const filtersSchema = z.strictObject({
  offer_type: z.enum(OFFER_TYPES).optional(),
  property_type: z.enum(PROPERTY_TYPES).optional(),
  city: text.optional(),
  neighborhood: text.optional(),
  rooms: integer.pipe(z.int().min(0).max(2147483647)).optional(),
  min_price: price.optional(),
  max_price: price.optional(),
  limit: integer.pipe(z.int().min(1).max(10)).default(5),
});

// Use the same character mapping here and in PostgreSQL translate().
const variants = 'أإآةى٠١٢٣٤٥٦٧٨٩';
const canonical = 'اااهي0123456789';
function normalize(value) {
  return Array.from(value.toLowerCase(), (ch) => canonical[variants.indexOf(ch)] ?? ch).join('');
}

const neighborhoods = [
  ['التجمع', 'التجمع الخامس', 'Tagamoa', 'Fifth Settlement'],
  ['الزمالك', 'Zamalek'],
  ['مدينة نصر', 'Nasr City'],
  ['المعادي', 'Maadi'],
  ['مصر الجديدة', 'Heliopolis'],
  ['الشيخ زايد', 'Sheikh Zayed'],
  ['6 أكتوبر', '6th of October'],
].map((group) => group.map(normalize));

function neighborhoodCondition(value) {
  const term = normalize(value);
  const aliases = neighborhoods.find((group) => group.includes(term)) ?? [term];
  // strpos treats '%' and '_' literally, unlike LIKE patterns.
  const area = Prisma.sql`lower(translate(l."area", ${variants}, ${canonical}))`;
  return Prisma.sql`(${Prisma.join(aliases.map((alias) => Prisma.sql`strpos(${area}, ${alias}) > 0`), ' OR ')})`;
}

function parseFilters(url) {
  // Preserve duplicate and bracketed keys even if the Express parser would discard them.
  const start = url.indexOf('?');
  const params = new URLSearchParams(start < 0 ? '' : url.slice(start));
  const query = Object.create(null);
  for (const [key, value] of params) {
    if (!Object.hasOwn(filtersSchema.shape, key)) return { code: 'UNKNOWN_FILTER' };
    if (Object.hasOwn(query, key)) return { code: 'REPEATED_FILTER' };
    query[key] = value;
  }
  const parsed = filtersSchema.safeParse(query);
  if (!parsed.success) return { code: 'INVALID_FILTER', field: parsed.error.issues[0].path[0] };
  const { min_price, max_price } = parsed.data;
  if (min_price > max_price) return { code: 'INVALID_PRICE_RANGE' };
  return { filters: parsed.data };
}

export async function listAssistantListings(req, res) {
  const { filters, ...error } = parseFilters(req.originalUrl);
  if (!filters) return res.status(400).json({ success: false, ...error });

  try {
    const conditions = [Prisma.sql`l."status" = 'active' AND l."moderationStatus" = 'approved' AND b."status" = 'active'`];
    if (filters.offer_type) conditions.push(Prisma.sql`l."offerType" = ${filters.offer_type}`);
    if (filters.property_type) conditions.push(Prisma.sql`l."propertyType" = ${filters.property_type}`);
    if (filters.city) conditions.push(Prisma.sql`l."city" = ${filters.city}`);
    if (filters.neighborhood) conditions.push(neighborhoodCondition(filters.neighborhood));
    if (filters.rooms !== undefined) conditions.push(Prisma.sql`l."rooms" = ${filters.rooms}`);
    if (filters.min_price !== undefined) conditions.push(Prisma.sql`l."price" >= ${filters.min_price}`);
    if (filters.max_price !== undefined) conditions.push(Prisma.sql`l."price" <= ${filters.max_price}`);

    const matches = Prisma.sql`FROM "Listing" l JOIN "User" b ON b."id" = l."brokerId"
      WHERE ${Prisma.join(conditions, ' AND ')}`;
    const ranked = await prisma.$queryRaw(Prisma.sql`
      SELECT l."id", count(*) OVER () AS total ${matches}
      ORDER BY ${boostPriority(new Date())} DESC, l."createdAt" DESC, l."id"
      LIMIT ${filters.limit}
    `);

    // A fresh read rechecks visibility and every filter after ranking, including broker status.
    const ids = ranked.map(({ id }) => id);
    const rows = ids.length ? await prisma.$queryRaw(Prisma.sql`
      SELECT l."id", l."propertyType" AS property_type, l."offerType" AS offer_type,
        l."price", l."city", l."area", l."rooms", l."sizeSqm" AS size_sqm, l."images"
      ${matches} AND l."id" IN (${Prisma.join(ids)})
    `) : [];
    const byId = new Map(rows.map(({ images, ...row }) => [row.id, {
      ...row, image_url: parseImages(images)[0] ?? null,
    }]));
    const listings = ids.map((id) => byId.get(id)).filter(Boolean);
    return res.json({ success: true, listings, total: Number(ranked[0]?.total ?? 0), filters });
  } catch {
    return res.status(500).json({ success: false, code: 'ASSISTANT_SEARCH_FAILED' });
  }
}
