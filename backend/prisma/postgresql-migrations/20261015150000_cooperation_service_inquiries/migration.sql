CREATE TABLE "CooperationServiceInquiry" (
    "id" TEXT NOT NULL,
    "inquiryNo" TEXT NOT NULL,
    "businessType" TEXT NOT NULL,
    "serviceType" TEXT NOT NULL,
    "serviceName" TEXT NOT NULL,
    "storeScopeMode" TEXT NOT NULL DEFAULT 'selected_stores',
    "storeIds" JSONB NOT NULL DEFAULT '[]',
    "requirement" JSONB NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'published',
    "responseDueAt" TIMESTAMP(3),
    "selectionSnapshot" JSONB NOT NULL DEFAULT '{}',
    "selectedAt" TIMESTAMP(3),
    "selectedById" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CooperationServiceInquiry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CooperationServiceInquiryResponse" (
    "id" TEXT NOT NULL,
    "inquiryId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "priceCents" INTEGER,
    "pricingUnit" TEXT NOT NULL DEFAULT 'fixed',
    "note" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'invited',
    "submittedById" TEXT,
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CooperationServiceInquiryResponse_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CooperationServiceInquiry_inquiryNo_key" ON "CooperationServiceInquiry"("inquiryNo");
CREATE INDEX "CooperationInquiry_business_service_status_created_idx" ON "CooperationServiceInquiry"("businessType", "serviceType", "status", "createdAt");
CREATE INDEX "CooperationServiceInquiry_status_responseDueAt_idx" ON "CooperationServiceInquiry"("status", "responseDueAt");
CREATE UNIQUE INDEX "CooperationServiceInquiryResponse_inquiryId_partnerId_key" ON "CooperationServiceInquiryResponse"("inquiryId", "partnerId");
CREATE INDEX "CooperationInquiryResponse_partner_status_created_idx" ON "CooperationServiceInquiryResponse"("partnerId", "status", "createdAt");
CREATE INDEX "CooperationInquiryResponse_inquiry_status_price_idx" ON "CooperationServiceInquiryResponse"("inquiryId", "status", "priceCents");

ALTER TABLE "CooperationServiceInquiryResponse" ADD CONSTRAINT "CooperationServiceInquiryResponse_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "CooperationServiceInquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CooperationServiceInquiryResponse" ADD CONSTRAINT "CooperationServiceInquiryResponse_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "CooperationPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
