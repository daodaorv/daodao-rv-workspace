CREATE TABLE "SalesTransactionOrder" (
  "id" TEXT NOT NULL,
  "orderNo" TEXT NOT NULL,
  "businessType" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "buyerAccountId" TEXT,
  "ownerPartyId" TEXT,
  "salesPartyId" TEXT,
  "resourceId" TEXT,
  "resourceSnapshot" JSONB NOT NULL,
  "feeSnapshot" JSONB NOT NULL,
  "attributionSnapshot" JSONB,
  "supplierSettlementSnapshot" JSONB,
  "totalAmountCents" INTEGER NOT NULL,
  "paidAmountCents" INTEGER NOT NULL DEFAULT 0,
  "refundedAmountCents" INTEGER NOT NULL DEFAULT 0,
  "commissionPlanId" TEXT,
  "commissionPlanVersion" INTEGER,
  "commissionFrozenAt" TIMESTAMP(3),
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SalesTransactionOrder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SalesTransactionOrder_orderNo_key" ON "SalesTransactionOrder"("orderNo");
CREATE INDEX "SalesTransactionOrder_businessType_status_createdAt_idx" ON "SalesTransactionOrder"("businessType", "status", "createdAt");
CREATE INDEX "SalesTransactionOrder_buyerAccountId_createdAt_idx" ON "SalesTransactionOrder"("buyerAccountId", "createdAt");
CREATE INDEX "SalesTransactionOrder_ownerPartyId_createdAt_idx" ON "SalesTransactionOrder"("ownerPartyId", "createdAt");
CREATE INDEX "SalesTransactionOrder_salesPartyId_createdAt_idx" ON "SalesTransactionOrder"("salesPartyId", "createdAt");
