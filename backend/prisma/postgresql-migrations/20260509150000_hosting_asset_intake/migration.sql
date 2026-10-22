ALTER TABLE "HostingOwnerCarApplication"
  ADD COLUMN "assetStatus" TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN "vin" TEXT,
  ADD COLUMN "vehicleId" TEXT,
  ADD COLUMN "bindingId" TEXT,
  ADD COLUMN "contractNo" TEXT,
  ADD COLUMN "contractFileUrl" TEXT,
  ADD COLUMN "signatureAssetUrl" TEXT,
  ADD COLUMN "onboardedAt" TIMESTAMP(3),
  ADD COLUMN "assetSnapshot" JSONB;

ALTER TABLE "HostingVehicleBinding"
  ADD COLUMN "signatureAssetUrl" TEXT;

CREATE TABLE "FulfillmentTaskCompletionResult" (
  "id" TEXT NOT NULL,
  "taskId" TEXT NOT NULL,
  "taskType" TEXT NOT NULL,
  "resultType" TEXT NOT NULL DEFAULT 'normal',
  "status" TEXT NOT NULL DEFAULT 'completed',
  "summary" TEXT,
  "costCents" INTEGER NOT NULL DEFAULT 0,
  "checklist" JSONB NOT NULL,
  "metrics" JSONB NOT NULL,
  "attachments" JSONB NOT NULL,
  "issueReports" JSONB NOT NULL,
  "assetIntake" JSONB,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FulfillmentTaskCompletionResult_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FulfillmentTaskCompletionResult_taskId_key"
  ON "FulfillmentTaskCompletionResult"("taskId");

CREATE INDEX "FulfillmentTaskCompletionResult_taskType_createdAt_idx"
  ON "FulfillmentTaskCompletionResult"("taskType", "createdAt");

CREATE INDEX "FulfillmentTaskCompletionResult_createdById_createdAt_idx"
  ON "FulfillmentTaskCompletionResult"("createdById", "createdAt");

CREATE INDEX "HostingOwnerCarApplication_assetStatus_updatedAt_idx"
  ON "HostingOwnerCarApplication"("assetStatus", "updatedAt");

CREATE INDEX "HostingOwnerCarApplication_vin_idx"
  ON "HostingOwnerCarApplication"("vin");

CREATE INDEX "HostingOwnerCarApplication_vehicleId_idx"
  ON "HostingOwnerCarApplication"("vehicleId");

CREATE INDEX "HostingOwnerCarApplication_bindingId_idx"
  ON "HostingOwnerCarApplication"("bindingId");

ALTER TABLE "FulfillmentTaskCompletionResult"
  ADD CONSTRAINT "FulfillmentTaskCompletionResult_taskId_fkey"
  FOREIGN KEY ("taskId") REFERENCES "FulfillmentTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;
