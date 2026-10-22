-- CreateTable
CREATE TABLE "OrderIncidentResolutionLedger" (
    "id" TEXT NOT NULL,
    "resolutionNo" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "reportNo" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "responsibility" TEXT NOT NULL,
    "claimStatus" TEXT NOT NULL DEFAULT 'not_required',
    "claimAmount" INTEGER NOT NULL DEFAULT 0,
    "approvedClaimAmount" INTEGER NOT NULL DEFAULT 0,
    "compensationType" TEXT NOT NULL DEFAULT 'none',
    "compensationAmount" INTEGER NOT NULL DEFAULT 0,
    "deductGuaranteeAmount" INTEGER NOT NULL DEFAULT 0,
    "resolution" TEXT NOT NULL,
    "negotiationSummary" TEXT,
    "attachments" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "settledAt" TIMESTAMP(3),
    "operatedAt" TIMESTAMP(3),
    "operatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderIncidentResolutionLedger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrderIncidentResolutionLedger_resolutionNo_key" ON "OrderIncidentResolutionLedger"("resolutionNo");

-- CreateIndex
CREATE INDEX "OrderIncidentResolutionLedger_incidentId_createdAt_idx" ON "OrderIncidentResolutionLedger"("incidentId", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentResolutionLedger_orderId_createdAt_idx" ON "OrderIncidentResolutionLedger"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentResolutionLedger_orderNo_createdAt_idx" ON "OrderIncidentResolutionLedger"("orderNo", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentResolutionLedger_accountId_status_createdAt_idx" ON "OrderIncidentResolutionLedger"("accountId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentResolutionLedger_responsibility_status_createdAt_idx" ON "OrderIncidentResolutionLedger"("responsibility", "status", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentResolutionLedger_claimStatus_status_createdAt_idx" ON "OrderIncidentResolutionLedger"("claimStatus", "status", "createdAt");

-- AddForeignKey
ALTER TABLE "OrderIncidentResolutionLedger" ADD CONSTRAINT "OrderIncidentResolutionLedger_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "OrderIncidentReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIncidentResolutionLedger" ADD CONSTRAINT "OrderIncidentResolutionLedger_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIncidentResolutionLedger" ADD CONSTRAINT "OrderIncidentResolutionLedger_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIncidentResolutionLedger" ADD CONSTRAINT "OrderIncidentResolutionLedger_operatedById_fkey" FOREIGN KEY ("operatedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
