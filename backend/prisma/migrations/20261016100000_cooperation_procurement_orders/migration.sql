CREATE TABLE "CooperationProcurementOrder" (
    "id" TEXT NOT NULL,
    "procurementNo" TEXT NOT NULL,
    "inquiryId" TEXT NOT NULL,
    "responseId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "businessType" TEXT NOT NULL,
    "serviceType" TEXT NOT NULL,
    "serviceName" TEXT NOT NULL,
    "storeIds" JSONB NOT NULL,
    "requirementSnapshot" JSONB NOT NULL,
    "quotedCents" INTEGER NOT NULL,
    "pricingUnit" TEXT NOT NULL,
    "quoteSnapshot" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending_fulfillment',
    "completionNote" TEXT,
    "evidenceAssetIds" JSONB NOT NULL DEFAULT '[]',
    "completedAt" TIMESTAMP(3),
    "acceptanceSnapshot" JSONB,
    "acceptedAt" TIMESTAMP(3),
    "acceptedById" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CooperationProcurementOrder_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CooperationProcurementOrder_procurementNo_key" ON "CooperationProcurementOrder"("procurementNo");
CREATE UNIQUE INDEX "CooperationProcurementOrder_inquiryId_key" ON "CooperationProcurementOrder"("inquiryId");
CREATE UNIQUE INDEX "CooperationProcurementOrder_responseId_key" ON "CooperationProcurementOrder"("responseId");
CREATE INDEX "CooperationProcurementOrder_partnerId_status_createdAt_idx" ON "CooperationProcurementOrder"("partnerId", "status", "createdAt");
CREATE INDEX "CooperationProcurementOrder_status_createdAt_idx" ON "CooperationProcurementOrder"("status", "createdAt");
CREATE INDEX "CooperationProcurementOrder_businessType_serviceType_status_idx" ON "CooperationProcurementOrder"("businessType", "serviceType", "status");

ALTER TABLE "CooperationProcurementOrder" ADD CONSTRAINT "CooperationProcurementOrder_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "CooperationServiceInquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CooperationProcurementOrder" ADD CONSTRAINT "CooperationProcurementOrder_responseId_fkey" FOREIGN KEY ("responseId") REFERENCES "CooperationServiceInquiryResponse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CooperationProcurementOrder" ADD CONSTRAINT "CooperationProcurementOrder_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "CooperationPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
