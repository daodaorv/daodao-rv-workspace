ALTER TABLE "Order"
  ADD COLUMN "insurancePlanName" TEXT,
  ADD COLUMN "additionalServices" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "serviceFee" INTEGER NOT NULL DEFAULT 0;
