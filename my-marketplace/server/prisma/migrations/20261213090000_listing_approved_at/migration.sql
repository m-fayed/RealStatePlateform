ALTER TABLE "Listing" ADD COLUMN "approvedAt" DATETIME;

UPDATE "Listing"
SET "approvedAt" = COALESCE("updatedAt", "createdAt")
WHERE "moderationStatus" = 'approved';
