ALTER TABLE "FinancialPostingLedger"
  ADD COLUMN "debitAccountCode" TEXT,
  ADD COLUMN "debitAccountName" TEXT,
  ADD COLUMN "creditAccountCode" TEXT,
  ADD COLUMN "creditAccountName" TEXT;

CREATE TABLE "ChannelCallbackJob" (
  "id" TEXT NOT NULL,
  "jobNo" TEXT NOT NULL,
  "businessType" TEXT NOT NULL,
  "channel" TEXT NOT NULL,
  "channelTransactionNo" TEXT NOT NULL,
  "signatureStatus" TEXT NOT NULL,
  "processingStatus" TEXT NOT NULL,
  "retryCount" INTEGER NOT NULL DEFAULT 0,
  "maxRetryCount" INTEGER NOT NULL DEFAULT 3,
  "relatedType" TEXT NOT NULL,
  "relatedId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "requestPayload" JSONB NOT NULL,
  "responsePayload" JSONB,
  "errorMessage" TEXT,
  "nextRetryAt" TIMESTAMP(3),
  "processedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ChannelCallbackJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ChannelCallbackJob_jobNo_key" ON "ChannelCallbackJob"("jobNo");
CREATE UNIQUE INDEX "ChannelCallbackJob_idempotencyKey_key" ON "ChannelCallbackJob"("idempotencyKey");
CREATE INDEX "ChannelCallbackJob_businessType_processingStatus_createdAt_idx" ON "ChannelCallbackJob"("businessType", "processingStatus", "createdAt");
CREATE INDEX "ChannelCallbackJob_channel_channelTransactionNo_idx" ON "ChannelCallbackJob"("channel", "channelTransactionNo");
CREATE INDEX "ChannelCallbackJob_processingStatus_nextRetryAt_idx" ON "ChannelCallbackJob"("processingStatus", "nextRetryAt");
CREATE INDEX "ChannelCallbackJob_relatedType_relatedId_createdAt_idx" ON "ChannelCallbackJob"("relatedType", "relatedId", "createdAt");

CREATE TABLE "ReconciliationFile" (
  "id" TEXT NOT NULL,
  "fileNo" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "query" JSONB,
  "summary" JSONB,
  "rowCount" INTEGER NOT NULL,
  "byteSize" INTEGER NOT NULL,
  "csvText" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ReconciliationFile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReconciliationFile_fileNo_key" ON "ReconciliationFile"("fileNo");
CREATE INDEX "ReconciliationFile_scope_createdAt_idx" ON "ReconciliationFile"("scope", "createdAt");