ALTER TABLE "Vehicle" ADD COLUMN "vehicleType" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Vehicle" RENAME COLUMN "businessUses" TO "businessForms";
ALTER TABLE "Vehicle" ADD COLUMN "brandModelProfileId" TEXT;
ALTER TABLE "Vehicle" ADD COLUMN "rentalBasePriceCents" INTEGER;
UPDATE "Vehicle" SET "rentalBasePriceCents" = "dailyPrice";
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_rentalBasePriceCents_nonnegative" CHECK ("rentalBasePriceCents" >= 0);

CREATE TABLE "BrandModelProfile" (
  "id" TEXT NOT NULL,
  "brand" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "vehicleType" TEXT NOT NULL,
  "images" JSONB NOT NULL,
  "seats" INTEGER NOT NULL DEFAULT 0,
  "beds" INTEGER NOT NULL DEFAULT 0,
  "dimensions" JSONB NOT NULL DEFAULT '{}',
  "fuelType" TEXT NOT NULL DEFAULT '',
  "transmission" TEXT NOT NULL DEFAULT '',
  "features" JSONB NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'active',
  "confirmedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BrandModelProfile_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "BrandModelProfile_brand_model_idx" ON "BrandModelProfile"("brand", "model");
CREATE INDEX "BrandModelProfile_vehicleType_status_idx" ON "BrandModelProfile"("vehicleType", "status");

CREATE TABLE "VehicleCostRecord" (
  "id" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "costType" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "effectiveFrom" TIMESTAMP(3) NOT NULL,
  "effectiveTo" TIMESTAMP(3),
  "source" TEXT,
  "remark" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VehicleCostRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "VehicleCostRecord_vehicleId_costType_effectiveFrom_idx" ON "VehicleCostRecord"("vehicleId", "costType", "effectiveFrom");
CREATE INDEX "VehicleCostRecord_costType_effectiveFrom_effectiveTo_idx" ON "VehicleCostRecord"("costType", "effectiveFrom", "effectiveTo");

CREATE INDEX "Vehicle_brandModelProfileId_idx" ON "Vehicle"("brandModelProfileId");
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_brandModelProfileId_fkey" FOREIGN KEY ("brandModelProfileId") REFERENCES "BrandModelProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "VehicleCostRecord" ADD CONSTRAINT "VehicleCostRecord_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Order" ADD COLUMN "pricingSnapshot" JSONB;
ALTER TABLE "Order" ADD COLUMN "vehicleCostSnapshot" JSONB;
ALTER TABLE "OrderExtensionRequest" ADD COLUMN "pricingSnapshot" JSONB;
ALTER TABLE "OrderExtensionRequest" ADD COLUMN "vehicleCostSnapshot" JSONB;
CREATE TABLE "VehicleRentalPriceRule" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('city', 'season', 'custom')),
  "amountCents" INTEGER NOT NULL,
  "priority" INTEGER NOT NULL DEFAULT 0,
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
  "startDate" TEXT NOT NULL,
  "endDate" TEXT NOT NULL,
  "cityId" TEXT,
  "vehicleIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "active" BOOLEAN NOT NULL DEFAULT true,
  "reason" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CHECK ("endDate" >= "startDate")
);
CREATE INDEX "VehicleRentalPriceRule_kind_active_startDate_endDate_idx" ON "VehicleRentalPriceRule" ("kind", "active", "startDate", "endDate");
CREATE INDEX "VehicleRentalPriceRule_cityId_active_idx" ON "VehicleRentalPriceRule" ("cityId", "active");
