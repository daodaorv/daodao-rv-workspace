CREATE TABLE "SupplierSettlementCredit" (
  "id" TEXT NOT NULL,
  "settlementId" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "createdById" TEXT NOT NULL,
  "reviewedById" TEXT,
  "reviewReason" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SupplierSettlementCredit_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SupplierSettlementCredit_amount_check" CHECK ("amountCents" > 0),
  CONSTRAINT "SupplierSettlementCredit_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "SupplierSettlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SupplierSettlementCredit_settlementId_reference_key" ON "SupplierSettlementCredit"("settlementId", "reference");
CREATE INDEX "SupplierSettlementCredit_settlementId_status_idx" ON "SupplierSettlementCredit"("settlementId", "status");
