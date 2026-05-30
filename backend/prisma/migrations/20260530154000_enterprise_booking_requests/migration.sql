CREATE TABLE "EnterpriseBookingRequest" (
    "id" TEXT NOT NULL,
    "requestNo" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "contactEmail" TEXT,
    "businessScenario" TEXT NOT NULL,
    "vehicleCount" INTEGER NOT NULL,
    "attendeeCount" INTEGER NOT NULL,
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "pickupCity" TEXT,
    "pickupStoreId" TEXT,
    "returnStoreId" TEXT,
    "itinerary" TEXT,
    "budgetAmount" INTEGER,
    "contractRequired" BOOLEAN NOT NULL DEFAULT true,
    "invoiceRequired" BOOLEAN NOT NULL DEFAULT true,
    "creditRequired" BOOLEAN NOT NULL DEFAULT false,
    "settlementMethod" TEXT NOT NULL DEFAULT 'offline_bank_transfer',
    "contractStatus" TEXT NOT NULL DEFAULT 'pending',
    "invoiceStatus" TEXT NOT NULL DEFAULT 'pending',
    "creditStatus" TEXT NOT NULL DEFAULT 'not_required',
    "settlementStatus" TEXT NOT NULL DEFAULT 'pending',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "riskNotes" TEXT,
    "reviewRemark" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EnterpriseBookingRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EnterpriseBookingRequest_requestNo_key" ON "EnterpriseBookingRequest"("requestNo");
CREATE INDEX "EnterpriseBookingRequest_accountId_createdAt_idx" ON "EnterpriseBookingRequest"("accountId", "createdAt");
CREATE INDEX "EnterpriseBookingRequest_status_createdAt_idx" ON "EnterpriseBookingRequest"("status", "createdAt");
CREATE INDEX "EnterpriseBookingRequest_businessScenario_status_createdAt_idx" ON "EnterpriseBookingRequest"("businessScenario", "status", "createdAt");
CREATE INDEX "EnterpriseBookingRequest_pickupStoreId_startTime_idx" ON "EnterpriseBookingRequest"("pickupStoreId", "startTime");
CREATE INDEX "EnterpriseBookingRequest_returnStoreId_endTime_idx" ON "EnterpriseBookingRequest"("returnStoreId", "endTime");
CREATE INDEX "EnterpriseBookingRequest_settlementStatus_createdAt_idx" ON "EnterpriseBookingRequest"("settlementStatus", "createdAt");

ALTER TABLE "EnterpriseBookingRequest" ADD CONSTRAINT "EnterpriseBookingRequest_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EnterpriseBookingRequest" ADD CONSTRAINT "EnterpriseBookingRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EnterpriseBookingRequest" ADD CONSTRAINT "EnterpriseBookingRequest_pickupStoreId_fkey" FOREIGN KEY ("pickupStoreId") REFERENCES "Store"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EnterpriseBookingRequest" ADD CONSTRAINT "EnterpriseBookingRequest_returnStoreId_fkey" FOREIGN KEY ("returnStoreId") REFERENCES "Store"("id") ON DELETE SET NULL ON UPDATE CASCADE;
