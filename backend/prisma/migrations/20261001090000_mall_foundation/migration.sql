ALTER TABLE "SalesTransactionOrder" ADD COLUMN "listingId" TEXT;
ALTER TABLE "SalesTransactionOrder" ADD COLUMN "quoteId" TEXT;
ALTER TABLE "SalesTransactionOrder" ADD COLUMN "vehicleId" TEXT;
ALTER TABLE "SalesTransactionOrder" ADD COLUMN "brandModelProfileId" TEXT;
ALTER TABLE "SalesTransactionOrder" ADD COLUMN "consignmentMandateId" TEXT;
ALTER TABLE "SalesTransactionOrder" ADD COLUMN "saleMode" TEXT;
CREATE INDEX "SalesTransactionOrder_listingId_createdAt_idx" ON "SalesTransactionOrder"("listingId", "createdAt");
CREATE INDEX "SalesTransactionOrder_vehicleId_status_idx" ON "SalesTransactionOrder"("vehicleId", "status");

CREATE TABLE "SalesListing" (
  "id" TEXT NOT NULL,
  "listingType" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "title" TEXT NOT NULL,
  "brandModelProfileId" TEXT,
  "vehicleId" TEXT,
  "storeId" TEXT,
  "sourceType" TEXT,
  "consignmentMandateId" TEXT,
  "currentQuoteId" TEXT,
  "media" JSONB NOT NULL,
  "publicSnapshot" JSONB NOT NULL,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SalesListing_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SalesListing_listingType_status_createdAt_idx" ON "SalesListing"("listingType", "status", "createdAt");
CREATE INDEX "SalesListing_vehicleId_status_idx" ON "SalesListing"("vehicleId", "status");
CREATE INDEX "SalesListing_storeId_status_createdAt_idx" ON "SalesListing"("storeId", "status", "createdAt");

CREATE TABLE "SalesListingQuote" (
  "id" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "depositCents" INTEGER,
  "validUntil" TIMESTAMP(3),
  "snapshot" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SalesListingQuote_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SalesListingQuote_listingId_version_key" ON "SalesListingQuote"("listingId", "version");
CREATE INDEX "SalesListingQuote_listingId_status_idx" ON "SalesListingQuote"("listingId", "status");

CREATE TABLE "ConsignmentMandate" (
  "id" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'submitted',
  "ownerAccountId" TEXT NOT NULL,
  "vehicleId" TEXT,
  "storeId" TEXT,
  "evaluation" JSONB NOT NULL,
  "authorization" JSONB NOT NULL,
  "settlement" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ConsignmentMandate_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ConsignmentMandate_ownerAccountId_createdAt_idx" ON "ConsignmentMandate"("ownerAccountId", "createdAt");
CREATE INDEX "ConsignmentMandate_vehicleId_status_idx" ON "ConsignmentMandate"("vehicleId", "status");

CREATE TABLE "SalesLead" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "listingId" TEXT,
  "message" TEXT,
  "status" TEXT NOT NULL DEFAULT 'new',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SalesLead_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SalesLead_accountId_createdAt_idx" ON "SalesLead"("accountId", "createdAt");
CREATE INDEX "SalesLead_listingId_status_createdAt_idx" ON "SalesLead"("listingId", "status", "createdAt");

CREATE TABLE "VehicleViewingAppointment" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "storeId" TEXT,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "contact" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'requested',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VehicleViewingAppointment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "VehicleViewingAppointment_accountId_createdAt_idx" ON "VehicleViewingAppointment"("accountId", "createdAt");
CREATE INDEX "VehicleViewingAppointment_listingId_startsAt_status_idx" ON "VehicleViewingAppointment"("listingId", "startsAt", "status");

CREATE TABLE "VehicleSaleApplication" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "vehicleId" TEXT,
  "brandModelText" TEXT,
  "contact" JSONB NOT NULL,
  "vehicleInfo" JSONB NOT NULL,
  "imageUrls" JSONB NOT NULL,
  "storeId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'submitted',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VehicleSaleApplication_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "VehicleSaleApplication_accountId_createdAt_idx" ON "VehicleSaleApplication"("accountId", "createdAt");
CREATE INDEX "VehicleSaleApplication_status_createdAt_idx" ON "VehicleSaleApplication"("status", "createdAt");
ALTER TABLE "SalesListingQuote" ADD CONSTRAINT "SalesListingQuote_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "SalesListing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SalesListing" ADD CONSTRAINT "SalesListing_currentQuoteId_fkey" FOREIGN KEY ("currentQuoteId") REFERENCES "SalesListingQuote"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "SalesListing_currentQuoteId_key" ON "SalesListing"("currentQuoteId");
