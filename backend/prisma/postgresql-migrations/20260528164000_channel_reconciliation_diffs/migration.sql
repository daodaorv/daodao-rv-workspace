CREATE TABLE "ChannelReconciliationBatch" (
  "id" TEXT NOT NULL,
  "batchNo" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending_review',
  "internalFileId" TEXT,
  "internalFileName" TEXT,
  "channelStatementFileName" TEXT NOT NULL,
  "summary" JSONB NOT NULL,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ChannelReconciliationBatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ChannelReconciliationDifference" (
  "id" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "differenceType" TEXT NOT NULL,
  "transactionId" TEXT NOT NULL,
  "internalAmount" INTEGER,
  "channelAmount" INTEGER,
  "internalStatus" TEXT,
  "channelStatus" TEXT,
  "channelRowCount" INTEGER,
  "reviewAction" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending_review',
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ChannelReconciliationDifference_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ChannelReconciliationBatch_batchNo_key"
ON "ChannelReconciliationBatch"("batchNo");

CREATE INDEX "ChannelReconciliationBatch_provider_createdAt_idx"
ON "ChannelReconciliationBatch"("provider", "createdAt");

CREATE INDEX "ChannelReconciliationBatch_status_createdAt_idx"
ON "ChannelReconciliationBatch"("status", "createdAt");

CREATE INDEX "ChannelReconciliationBatch_internalFileId_idx"
ON "ChannelReconciliationBatch"("internalFileId");

CREATE INDEX "ChannelReconciliationDifference_batchId_differenceType_idx"
ON "ChannelReconciliationDifference"("batchId", "differenceType");

CREATE INDEX "ChannelReconciliationDifference_transactionId_idx"
ON "ChannelReconciliationDifference"("transactionId");

CREATE INDEX "ChannelReconciliationDifference_status_createdAt_idx"
ON "ChannelReconciliationDifference"("status", "createdAt");

ALTER TABLE "ChannelReconciliationDifference"
ADD CONSTRAINT "ChannelReconciliationDifference_batchId_fkey"
FOREIGN KEY ("batchId") REFERENCES "ChannelReconciliationBatch"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
