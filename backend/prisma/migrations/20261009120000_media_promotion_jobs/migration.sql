-- Persist media promotion intent so an application can recover after a process
-- crash between the database transaction and the external OSS move.
ALTER TABLE "HostingOwnerCarApplication"
  ADD COLUMN "mediaStatus" TEXT NOT NULL DEFAULT 'ready',
  ADD COLUMN "mediaOperationKey" TEXT,
  ADD COLUMN "licenseUploadSessionId" TEXT,
  ADD COLUMN "photoUploadSessionId" TEXT;

CREATE UNIQUE INDEX "HostingOwnerCarApplication_mediaOperationKey_key"
  ON "HostingOwnerCarApplication"("mediaOperationKey");

CREATE TABLE "MediaPromotionJob" (
  "id" TEXT NOT NULL,
  "operationKey" TEXT NOT NULL,
  "ownerType" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "plan" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leaseUntil" TIMESTAMP(3),
  "leaseToken" TEXT,
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MediaPromotionJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MediaPromotionJob_operationKey_key"
  ON "MediaPromotionJob"("operationKey");
CREATE INDEX "MediaPromotionJob_status_nextAttemptAt_idx"
  ON "MediaPromotionJob"("status", "nextAttemptAt");
CREATE INDEX "MediaPromotionJob_leaseUntil_idx"
  ON "MediaPromotionJob"("leaseUntil");
CREATE INDEX "MediaPromotionJob_ownerType_ownerId_idx"
  ON "MediaPromotionJob"("ownerType", "ownerId");
