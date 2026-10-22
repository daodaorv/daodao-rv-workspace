CREATE TABLE "SalesTransactionFinancialEvent" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "evidence" JSONB NOT NULL,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SalesTransactionFinancialEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SalesTransactionFinancialEvent_orderId_eventType_reference_key" ON "SalesTransactionFinancialEvent"("orderId", "eventType", "reference");
CREATE INDEX "SalesTransactionFinancialEvent_orderId_eventType_createdAt_idx" ON "SalesTransactionFinancialEvent"("orderId", "eventType", "createdAt");
ALTER TABLE "SalesTransactionFinancialEvent" ADD CONSTRAINT "SalesTransactionFinancialEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SalesTransactionOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
