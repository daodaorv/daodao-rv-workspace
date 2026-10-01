CREATE TABLE "CooperationPartnerServiceQuote" (
  "id" TEXT NOT NULL,
  "partnerId" TEXT NOT NULL,
  "serviceCatalogItemId" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "storeScopeMode" TEXT NOT NULL DEFAULT 'selected_stores',
  "storeIdsSnapshot" JSONB NOT NULL DEFAULT '[]',
  "priceCents" INTEGER NOT NULL,
  "pricingUnit" TEXT NOT NULL DEFAULT 'per_service',
  "status" TEXT NOT NULL DEFAULT 'draft',
  "validFrom" TIMESTAMP(3),
  "validTo" TIMESTAMP(3),
  "submittedAt" TIMESTAMP(3),
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewReason" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CooperationPartnerServiceQuote_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CooperationPartnerServiceQuote_partnerId_serviceCatalogItemId_version_key" ON "CooperationPartnerServiceQuote"("partnerId", "serviceCatalogItemId", "version");
CREATE INDEX "CooperationPartnerServiceQuote_partnerId_status_updatedAt_idx" ON "CooperationPartnerServiceQuote"("partnerId", "status", "updatedAt");
CREATE INDEX "CooperationPartnerServiceQuote_serviceCatalogItemId_status_validFrom_validTo_idx" ON "CooperationPartnerServiceQuote"("serviceCatalogItemId", "status", "validFrom", "validTo");
ALTER TABLE "CooperationPartnerServiceQuote" ADD CONSTRAINT "CooperationPartnerServiceQuote_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "CooperationPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CooperationPartnerServiceQuote" ADD CONSTRAINT "CooperationPartnerServiceQuote_serviceCatalogItemId_fkey" FOREIGN KEY ("serviceCatalogItemId") REFERENCES "ServiceCatalogItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CooperationPartnerServiceQuote" ADD CONSTRAINT "CooperationPartnerServiceQuote_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CooperationServiceOrder" ADD COLUMN "quoteId" TEXT;
CREATE INDEX "CooperationServiceOrder_quoteId_idx" ON "CooperationServiceOrder"("quoteId");
ALTER TABLE "CooperationServiceOrder" ADD CONSTRAINT "CooperationServiceOrder_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "CooperationPartnerServiceQuote"("id") ON DELETE SET NULL ON UPDATE CASCADE;
