-- CreateTable
CREATE TABLE "VehicleTransferRecord" (
  "id" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "fromStoreId" TEXT NOT NULL,
  "toStoreId" TEXT NOT NULL,
  "statusAfterTransfer" TEXT,
  "reason" TEXT NOT NULL,
  "scheduledAt" TIMESTAMP(3),
  "transferredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "VehicleTransferRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VehicleTransferRecord_vehicleId_transferredAt_idx" ON "VehicleTransferRecord"("vehicleId", "transferredAt");

-- CreateIndex
CREATE INDEX "VehicleTransferRecord_fromStoreId_transferredAt_idx" ON "VehicleTransferRecord"("fromStoreId", "transferredAt");

-- CreateIndex
CREATE INDEX "VehicleTransferRecord_toStoreId_transferredAt_idx" ON "VehicleTransferRecord"("toStoreId", "transferredAt");

-- AddForeignKey
ALTER TABLE "VehicleTransferRecord" ADD CONSTRAINT "VehicleTransferRecord_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleTransferRecord" ADD CONSTRAINT "VehicleTransferRecord_fromStoreId_fkey" FOREIGN KEY ("fromStoreId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleTransferRecord" ADD CONSTRAINT "VehicleTransferRecord_toStoreId_fkey" FOREIGN KEY ("toStoreId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
