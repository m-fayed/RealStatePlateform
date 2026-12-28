import { Prisma } from '@prisma/client';

export const PROPERTY_TYPES = [
  'apartment', 'villa', 'duplex', 'penthouse', 'studio',
  'shop', 'office', 'clinic', 'warehouse', 'land',
];
export const OFFER_TYPES = ['sale', 'rent'];

// Both search queries use l for Listing. Stored timestamps are UTC without a zone.
export function boostPriority(now) {
  return Prisma.sql`CASE
    WHEN l."isFeatured" = true AND l."featureType" = 'premium' AND (l."featuredUntil" IS NULL OR l."featuredUntil" > (${now} AT TIME ZONE 'UTC')) THEN 3
    WHEN l."isFeatured" = true AND l."featureType" = 'top' AND (l."featuredUntil" IS NULL OR l."featuredUntil" > (${now} AT TIME ZONE 'UTC')) THEN 2
    WHEN l."isFeatured" = true AND l."featureType" = 'badge' AND (l."featuredUntil" IS NULL OR l."featuredUntil" > (${now} AT TIME ZONE 'UTC')) THEN 1
    ELSE 0
  END`;
}
