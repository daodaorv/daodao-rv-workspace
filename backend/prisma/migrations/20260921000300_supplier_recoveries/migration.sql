CREATE TABLE "SupplierSettlementRecovery" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "settlementId" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL CHECK ("amountCents" > 0),
  "receivedAt" TIMESTAMP(3) NOT NULL,
  "proofAssetId" TEXT NOT NULL,
  "remark" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "createdById" TEXT NOT NULL,
  "reviewedById" TEXT,
  "reviewReason" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SupplierSettlementRecovery_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "SupplierSettlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SupplierSettlementRecovery_proofAssetId_key" ON "SupplierSettlementRecovery"("proofAssetId");
CREATE UNIQUE INDEX "SupplierSettlementRecovery_settlementId_reference_key" ON "SupplierSettlementRecovery"("settlementId", "reference");
CREATE INDEX "SupplierSettlementRecovery_settlementId_status_idx" ON "SupplierSettlementRecovery"("settlementId", "status");
