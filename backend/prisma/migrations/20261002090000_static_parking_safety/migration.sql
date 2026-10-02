ALTER TABLE "StaticParkingRenewal" ADD COLUMN "idempotencyKey" TEXT;
ALTER TABLE "StaticParkingRefund" ADD COLUMN "idempotencyKey" TEXT;
CREATE UNIQUE INDEX "StaticParkingRenewal_idempotencyKey_key" ON "StaticParkingRenewal"("idempotencyKey");
CREATE UNIQUE INDEX "StaticParkingRefund_idempotencyKey_key" ON "StaticParkingRefund"("idempotencyKey");
