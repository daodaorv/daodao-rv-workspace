CREATE TABLE "VehicleSalesReservation" (
  "id" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "listingId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'active',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "releasedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VehicleSalesReservation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VehicleSalesReservation_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "VehicleSalesReservation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SalesTransactionOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "VehicleSalesReservation_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "SalesListing"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "VehicleSalesReservation_status_check" CHECK ("status" IN ('active', 'released', 'sold')),
  CONSTRAINT "VehicleSalesReservation_release_check" CHECK (("status" = 'released') = ("releasedAt" IS NOT NULL))
);
CREATE UNIQUE INDEX "VehicleSalesReservation_active_vehicle_key" ON "VehicleSalesReservation"("vehicleId") WHERE "status" IN ('active', 'sold');
CREATE INDEX "VehicleSalesReservation_orderId_createdAt_idx" ON "VehicleSalesReservation"("orderId", "createdAt");
CREATE INDEX "VehicleSalesReservation_status_expiresAt_idx" ON "VehicleSalesReservation"("status", "expiresAt");
