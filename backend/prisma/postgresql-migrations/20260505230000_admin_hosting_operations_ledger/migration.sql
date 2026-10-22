ALTER TABLE "HostingVehicleBinding"
  ADD COLUMN "contractNo" TEXT,
  ADD COLUMN "contractStatus" TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN "contractSignedAt" TIMESTAMP(3),
  ADD COLUMN "contractStartDate" TIMESTAMP(3),
  ADD COLUMN "contractEndDate" TIMESTAMP(3),
  ADD COLUMN "contractFileUrl" TEXT,
  ADD COLUMN "revenueSharePercent" INTEGER;

CREATE INDEX "HostingVehicleBinding_contractStatus_createdAt_idx"
  ON "HostingVehicleBinding"("contractStatus", "createdAt");

