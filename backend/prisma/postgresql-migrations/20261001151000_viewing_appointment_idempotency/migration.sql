ALTER TABLE "VehicleViewingAppointment" ADD COLUMN "idempotencyKey" TEXT;
ALTER TABLE "VehicleViewingAppointment" ADD COLUMN "requestDigest" TEXT;
CREATE UNIQUE INDEX "VehicleViewingAppointment_accountId_idempotencyKey_key" ON "VehicleViewingAppointment"("accountId", "idempotencyKey");
