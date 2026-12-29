import { Prisma } from '@prisma/client';

export { PROPERTY_TYPES, OFFER_TYPES } from './publicSearch.js';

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

export function neighborhoodCondition(value) {
  const term = normalize(value);
  const aliases = neighborhoods.find((group) => group.includes(term)) ?? [term];
  // strpos treats '%' and '_' literally, unlike LIKE patterns.
  const area = Prisma.sql`lower(translate(l."area", ${variants}, ${canonical}))`;
  return Prisma.sql`(${Prisma.join(aliases.map((alias) => Prisma.sql`strpos(${area}, ${alias}) > 0`), ' OR ')})`;
}

// Both search queries use l for Listing. Stored timestamps are UTC without a zone.
export function boostPriority(now) {
  return Prisma.sql`CASE
    WHEN l."isFeatured" = true AND l."featureType" = 'premium' AND (l."featuredUntil" IS NULL OR l."featuredUntil" > (${now} AT TIME ZONE 'UTC')) THEN 3
    WHEN l."isFeatured" = true AND l."featureType" = 'top' AND (l."featuredUntil" IS NULL OR l."featuredUntil" > (${now} AT TIME ZONE 'UTC')) THEN 2
    WHEN l."isFeatured" = true AND l."featureType" = 'badge' AND (l."featuredUntil" IS NULL OR l."featuredUntil" > (${now} AT TIME ZONE 'UTC')) THEN 1
    ELSE 0
  END`;
}
