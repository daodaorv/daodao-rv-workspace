CREATE TABLE "VehicleOperatingAssignment" (
  "id" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "partnerId" TEXT NOT NULL,
  "basisPoints" INTEGER,
  "config" JSONB NOT NULL DEFAULT '{}',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  "createdById" TEXT NOT NULL,
  "endedById" TEXT,
  "reason" TEXT NOT NULL,
  "endReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VehicleOperatingAssignment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VehicleOperatingAssignment_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "VehicleOperatingAssignment_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "CooperationPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "VehicleOperatingAssignment_vehicleId_endedAt_idx" ON "VehicleOperatingAssignment"("vehicleId", "endedAt");
CREATE INDEX "VehicleOperatingAssignment_partnerId_endedAt_idx" ON "VehicleOperatingAssignment"("partnerId", "endedAt");
CREATE UNIQUE INDEX "VehicleOperatingAssignment_one_active_vehicle_idx" ON "VehicleOperatingAssignment"("vehicleId") WHERE "endedAt" IS NULL;
