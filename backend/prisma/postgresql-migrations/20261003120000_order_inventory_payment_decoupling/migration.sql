ALTER TABLE "Order"
  ADD COLUMN "inventoryDecisionStatus" TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN "inventoryDecisionReason" TEXT,
  ADD COLUMN "inventoryDecisionAt" TIMESTAMP(3),
  ADD COLUMN "inventoryDecisionById" TEXT,
  ADD COLUMN "paymentDeadline" TIMESTAMP(3),
  ADD COLUMN "pricingVersion" INTEGER NOT NULL DEFAULT 1;

CREATE INDEX "Order_inventoryDecisionStatus_paymentDeadline_idx"
  ON "Order"("inventoryDecisionStatus", "paymentDeadline");
