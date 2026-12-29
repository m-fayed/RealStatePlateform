CREATE TABLE "ListingCredit" (
    "listingId" TEXT NOT NULL,
    "brokerId" TEXT NOT NULL,
    "chargedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstApprovedAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),

    CONSTRAINT "ListingCredit_pkey" PRIMARY KEY ("listingId"),
    CONSTRAINT "ListingCredit_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ListingCredit_brokerId_fkey" FOREIGN KEY ("brokerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ListingCredit_brokerId_refundedAt_idx" ON "ListingCredit"("brokerId", "refundedAt");
