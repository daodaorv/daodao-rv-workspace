-- AlterTable
ALTER TABLE "Vehicle"
ADD COLUMN "modelCatalogId" TEXT;

-- CreateTable
CREATE TABLE "VehicleModelCatalog" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "brand" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "type" TEXT NOT NULL DEFAULT 'motorhome',
  "defaultDailyPrice" INTEGER NOT NULL,
  "seats" INTEGER NOT NULL DEFAULT 0,
  "beds" INTEGER NOT NULL DEFAULT 0,
  "transmission" TEXT NOT NULL DEFAULT 'automatic',
  "fuelType" TEXT NOT NULL DEFAULT 'diesel',
  "description" TEXT NOT NULL DEFAULT '',
  "image" TEXT NOT NULL DEFAULT '',
  "images" JSONB NOT NULL,
  "features" JSONB NOT NULL,
  "tags" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'active',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "VehicleModelCatalog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VehicleModelCatalog_code_key" ON "VehicleModelCatalog"("code");

-- CreateIndex
CREATE INDEX "VehicleModelCatalog_status_createdAt_idx" ON "VehicleModelCatalog"("status", "createdAt");

-- CreateIndex
CREATE INDEX "VehicleModelCatalog_brand_model_idx" ON "VehicleModelCatalog"("brand", "model");

-- CreateIndex
CREATE INDEX "Vehicle_modelCatalogId_idx" ON "Vehicle"("modelCatalogId");

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_modelCatalogId_fkey" FOREIGN KEY ("modelCatalogId") REFERENCES "VehicleModelCatalog"("id") ON DELETE SET NULL ON UPDATE CASCADE;
