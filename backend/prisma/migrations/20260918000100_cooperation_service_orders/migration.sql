CREATE TABLE "CooperationServiceOrder" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "serviceNo" TEXT NOT NULL UNIQUE,
  "partnerId" TEXT NOT NULL REFERENCES "CooperationPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "ruleId" TEXT NOT NULL REFERENCES "CooperationBusinessRule"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "storeId" TEXT NOT NULL REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "status" TEXT NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending','rejected','withdrawn')),
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
  "source" TEXT NOT NULL DEFAULT 'pc',
  "externalOrderNo" TEXT,
  "vehicleName" TEXT NOT NULL,
  "licensePlate" TEXT NOT NULL,
  "vehicleType" TEXT NOT NULL,
  "contactName" TEXT NOT NULL,
  "contactPhone" TEXT NOT NULL,
  "services" JSONB NOT NULL,
  "expectedStartAt" TIMESTAMP(3) NOT NULL,
  "expectedEndAt" TIMESTAMP(3),
  "payer" JSONB NOT NULL,
  "partnerSnapshot" JSONB NOT NULL,
  "ruleSnapshot" JSONB NOT NULL,
  "remark" TEXT NOT NULL DEFAULT '',
  "createdById" TEXT NOT NULL,
  "updatedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CooperationServiceOrder_expected_range" CHECK ("expectedEndAt" IS NULL OR "expectedEndAt" >= "expectedStartAt")
);
CREATE UNIQUE INDEX "CooperationServiceOrder_partnerId_source_externalOrderNo_key" ON "CooperationServiceOrder"("partnerId", "source", "externalOrderNo");
CREATE INDEX "CooperationServiceOrder_storeId_status_createdAt_idx" ON "CooperationServiceOrder"("storeId", "status", "createdAt");
CREATE INDEX "CooperationServiceOrder_partnerId_createdAt_idx" ON "CooperationServiceOrder"("partnerId", "createdAt");
