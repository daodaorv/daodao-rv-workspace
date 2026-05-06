-- AlterTable
ALTER TABLE "Vehicle"
ADD COLUMN "licensePlate" TEXT,
ADD COLUMN "vin" TEXT,
ADD COLUMN "sourceType" TEXT NOT NULL DEFAULT 'self_operated',
ADD COLUMN "operationCertificateNo" TEXT,
ADD COLUMN "insuranceStatus" TEXT,
ADD COLUMN "insuranceExpireAt" TIMESTAMP(3),
ADD COLUMN "inspectionExpireAt" TIMESTAMP(3),
ADD COLUMN "nextMaintenanceAt" TIMESTAMP(3),
ADD COLUMN "assetOwner" TEXT,
ADD COLUMN "adminNotes" TEXT;

-- AlterTable
ALTER TABLE "VehicleLock"
ADD COLUMN "lockType" TEXT NOT NULL DEFAULT 'customer_order',
ADD COLUMN "reason" TEXT,
ADD COLUMN "createdById" TEXT;

-- CreateTable
CREATE TABLE "VehicleOperationRecord" (
  "id" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "recordType" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'completed',
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "costCents" INTEGER NOT NULL DEFAULT 0,
  "mileage" INTEGER,
  "handlerName" TEXT,
  "description" TEXT,
  "attachments" JSONB NOT NULL,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "VehicleOperationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_licensePlate_key" ON "Vehicle"("licensePlate");

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_vin_key" ON "Vehicle"("vin");

-- CreateIndex
CREATE INDEX "Vehicle_storeId_status_idx" ON "Vehicle"("storeId", "status");

-- CreateIndex
CREATE INDEX "Vehicle_sourceType_status_idx" ON "Vehicle"("sourceType", "status");

-- CreateIndex
CREATE INDEX "VehicleOperationRecord_vehicleId_occurredAt_idx" ON "VehicleOperationRecord"("vehicleId", "occurredAt");

-- CreateIndex
CREATE INDEX "VehicleOperationRecord_recordType_occurredAt_idx" ON "VehicleOperationRecord"("recordType", "occurredAt");

-- CreateIndex
CREATE INDEX "VehicleLock_vehicleId_releasedAt_expiresAt_idx" ON "VehicleLock"("vehicleId", "releasedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "VehicleLock_lockType_createdAt_idx" ON "VehicleLock"("lockType", "createdAt");

-- AddForeignKey
ALTER TABLE "VehicleOperationRecord" ADD CONSTRAINT "VehicleOperationRecord_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
