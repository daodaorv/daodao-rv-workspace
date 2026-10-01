CREATE TABLE "SalesListingRevision" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "listingId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending_review',
  "title" TEXT NOT NULL,
  "media" JSONB NOT NULL,
  "publicSnapshot" JSONB NOT NULL,
  "quoteId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "reviewedById" TEXT,
  "reviewReason" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SalesListingRevision_status_check" CHECK ("status" IN ('pending_review','approved','rejected','published')),
  CONSTRAINT "SalesListingRevision_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "SalesListing"("id") ON DELETE RESTRICT,
  CONSTRAINT "SalesListingRevision_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "SalesListingQuote"("id") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "SalesListingRevision_listingId_version_key" ON "SalesListingRevision"("listingId","version");
CREATE INDEX "SalesListingRevision_listingId_status_idx" ON "SalesListingRevision"("listingId","status");
ALTER TABLE "SalesListing" ADD COLUMN "publishedRevisionId" TEXT, ADD COLUMN "pendingRevisionId" TEXT;
CREATE UNIQUE INDEX "SalesListing_publishedRevisionId_key" ON "SalesListing"("publishedRevisionId");
CREATE UNIQUE INDEX "SalesListing_pendingRevisionId_key" ON "SalesListing"("pendingRevisionId");
ALTER TABLE "SalesListing" ADD CONSTRAINT "SalesListing_publishedRevisionId_fkey" FOREIGN KEY ("publishedRevisionId") REFERENCES "SalesListingRevision"("id") ON DELETE RESTRICT;
ALTER TABLE "SalesListing" ADD CONSTRAINT "SalesListing_pendingRevisionId_fkey" FOREIGN KEY ("pendingRevisionId") REFERENCES "SalesListingRevision"("id") ON DELETE RESTRICT;
