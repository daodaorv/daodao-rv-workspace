CREATE TABLE "CommissionSettlementBatch" (
  "id" TEXT NOT NULL,
  "statementNo" TEXT NOT NULL,
  "partyId" TEXT NOT NULL,
  "partyRole" TEXT NOT NULL,
  "periodFrom" TIMESTAMP(3),
  "periodTo" TIMESTAMP(3),
  "totalCents" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "createdById" TEXT NOT NULL,
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "paymentReference" TEXT,
  "paymentProofAssetIds" JSONB NOT NULL DEFAULT '[]',
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CommissionSettlementBatch_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CommissionSettlementBatch_statementNo_key" ON "CommissionSettlementBatch"("statementNo");
CREATE INDEX "CommissionSettlementBatch_partyId_partyRole_status_createdAt_idx" ON "CommissionSettlementBatch"("partyId", "partyRole", "status", "createdAt");
ALTER TABLE "CommissionAllocation" ADD COLUMN "settlementBatchId" TEXT;
CREATE INDEX "CommissionAllocation_settlementBatchId_idx" ON "CommissionAllocation"("settlementBatchId");
ALTER TABLE "CommissionAllocation" ADD CONSTRAINT "CommissionAllocation_settlementBatchId_fkey" FOREIGN KEY ("settlementBatchId") REFERENCES "CommissionSettlementBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
