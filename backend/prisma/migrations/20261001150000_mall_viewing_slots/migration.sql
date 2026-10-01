ALTER TABLE "Store" ADD COLUMN "mallViewingCapacity" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Store" ADD CONSTRAINT "Store_mallViewingCapacity_check" CHECK ("mallViewingCapacity" BETWEEN 1 AND 50);
CREATE TABLE "MallViewingSlot" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "storeId" TEXT NOT NULL REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MallViewingSlot_duration_check" CHECK ("endsAt" = "startsAt" + INTERVAL '1 hour')
);
CREATE UNIQUE INDEX "MallViewingSlot_storeId_startsAt_key" ON "MallViewingSlot"("storeId", "startsAt");
ALTER TABLE "VehicleViewingAppointment" ADD COLUMN "slotId" TEXT;
ALTER TABLE "VehicleViewingAppointment" ADD CONSTRAINT "VehicleViewingAppointment_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "MallViewingSlot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "VehicleViewingAppointment_slotId_status_idx" ON "VehicleViewingAppointment"("slotId", "status");
