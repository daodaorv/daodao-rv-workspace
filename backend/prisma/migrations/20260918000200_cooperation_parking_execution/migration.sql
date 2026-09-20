ALTER TABLE "CooperationServiceOrder" DROP CONSTRAINT "CooperationServiceOrder_status_check";
ALTER TABLE "CooperationServiceOrder" ADD CONSTRAINT "CooperationServiceOrder_status_check" CHECK ("status" IN ('pending','rejected','withdrawn','confirmed','in_progress','completed'));
ALTER TABLE "CooperationServiceOrder"
  ADD COLUMN "signerAccountId" TEXT REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN "assigneeId" TEXT REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN "authorizationRef" TEXT,
  ADD COLUMN "confirmedAt" TIMESTAMP(3),
  ADD COLUMN "confirmedById" TEXT;
ALTER TABLE "FulfillmentTask" ADD COLUMN "cooperationServiceId" TEXT REFERENCES "CooperationServiceOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "FulfillmentTask_cooperationServiceId_taskType_key" ON "FulfillmentTask"("cooperationServiceId","taskType");
CREATE TABLE "CooperationParkingInterval" (
  "id" TEXT PRIMARY KEY,
  "serviceId" TEXT NOT NULL UNIQUE REFERENCES "CooperationServiceOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "licensePlate" TEXT NOT NULL,
  "storeId" TEXT NOT NULL REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "enteredAt" TIMESTAMP(3) NOT NULL,
  "exitedAt" TIMESTAMP(3),
  "entryRequestId" TEXT NOT NULL UNIQUE,
  "exitRequestId" TEXT UNIQUE,
  "entryTaskId" TEXT NOT NULL UNIQUE REFERENCES "FulfillmentTask"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "exitTaskId" TEXT UNIQUE REFERENCES "FulfillmentTask"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "enteredById" TEXT NOT NULL,
  "exitedById" TEXT,
  "days" INTEGER,
  "amountCents" INTEGER,
  "dateDetails" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CHECK ("exitedAt" IS NULL OR "exitedAt" >= "enteredAt"),
  CHECK (("exitedAt" IS NULL AND "days" IS NULL AND "amountCents" IS NULL AND "dateDetails" IS NULL AND "exitTaskId" IS NULL) OR ("exitedAt" IS NOT NULL AND "days" >= 0 AND "amountCents" >= 0 AND "dateDetails" IS NOT NULL AND "exitTaskId" IS NOT NULL))
);
-- 车牌只作为在场冲突拦截线索，不合并身份或转移归属。
CREATE UNIQUE INDEX "CooperationParkingInterval_active_plate" ON "CooperationParkingInterval"("licensePlate") WHERE "exitedAt" IS NULL;
CREATE INDEX "CooperationParkingInterval_storeId_enteredAt_idx" ON "CooperationParkingInterval"("storeId","enteredAt");
