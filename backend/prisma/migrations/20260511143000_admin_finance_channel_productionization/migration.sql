-- CreateTable
CREATE TABLE IF NOT EXISTS "FinancialPostingLedger" (
    "id" TEXT NOT NULL,
    "postingNo" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "businessCategory" TEXT NOT NULL,
    "glAccountCode" TEXT NOT NULL,
    "glAccountName" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CNY',
    "orderId" TEXT,
    "orderNo" TEXT,
    "paymentId" TEXT,
    "paymentNo" TEXT,
    "accountId" TEXT,
    "description" TEXT NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "postedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "operatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancialPostingLedger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ChannelCallbackJob" (
    "id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "businessType" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "externalEventId" TEXT NOT NULL,
    "signatureStatus" TEXT NOT NULL DEFAULT 'pending',
    "processingStatus" TEXT NOT NULL DEFAULT 'pending',
    "failureReason" TEXT,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "maxRetries" INTEGER NOT NULL DEFAULT 3,
    "nextRetryAt" TIMESTAMP(3),
    "finalFailedAt" TIMESTAMP(3),
    "requestHeaders" JSONB NOT NULL DEFAULT '{}',
    "requestPayload" JSONB NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3),
    "operatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChannelCallbackJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ReconciliationFile" (
    "id" TEXT NOT NULL,
    "fileNo" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileType" TEXT NOT NULL,
    "storageType" TEXT NOT NULL DEFAULT 'database',
    "storageKey" TEXT NOT NULL,
    "downloadUrl" TEXT,
    "checksum" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ready',
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "generatedById" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReconciliationFile_pkey" PRIMARY KEY ("id")
);

-- Backfill-compatible columns for environments that already have early DDR-54 table shapes.
ALTER TABLE "FinancialPostingLedger" ADD COLUMN IF NOT EXISTS "sourceType" TEXT;
ALTER TABLE "FinancialPostingLedger" ADD COLUMN IF NOT EXISTS "sourceId" TEXT;
ALTER TABLE "FinancialPostingLedger" ADD COLUMN IF NOT EXISTS "businessCategory" TEXT;
ALTER TABLE "FinancialPostingLedger" ADD COLUMN IF NOT EXISTS "glAccountCode" TEXT;
ALTER TABLE "FinancialPostingLedger" ADD COLUMN IF NOT EXISTS "glAccountName" TEXT;
ALTER TABLE "FinancialPostingLedger" ADD COLUMN IF NOT EXISTS "currency" TEXT DEFAULT 'CNY';
ALTER TABLE "FinancialPostingLedger" ADD COLUMN IF NOT EXISTS "paymentId" TEXT;
ALTER TABLE "FinancialPostingLedger" ADD COLUMN IF NOT EXISTS "paymentNo" TEXT;
ALTER TABLE "FinancialPostingLedger" ADD COLUMN IF NOT EXISTS "operatedById" TEXT;
ALTER TABLE "ChannelCallbackJob" ADD COLUMN IF NOT EXISTS "mode" TEXT;
ALTER TABLE "ChannelCallbackJob" ADD COLUMN IF NOT EXISTS "externalEventId" TEXT;
ALTER TABLE "ChannelCallbackJob" ADD COLUMN IF NOT EXISTS "failureReason" TEXT;
ALTER TABLE "ChannelCallbackJob" ADD COLUMN IF NOT EXISTS "maxRetries" INTEGER DEFAULT 3;
ALTER TABLE "ChannelCallbackJob" ADD COLUMN IF NOT EXISTS "finalFailedAt" TIMESTAMP(3);
ALTER TABLE "ChannelCallbackJob" ADD COLUMN IF NOT EXISTS "requestHeaders" JSONB DEFAULT '{}';
ALTER TABLE "ChannelCallbackJob" ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3);
ALTER TABLE "ChannelCallbackJob" ADD COLUMN IF NOT EXISTS "operatedById" TEXT;
ALTER TABLE "ReconciliationFile" ADD COLUMN IF NOT EXISTS "channel" TEXT;
ALTER TABLE "ReconciliationFile" ADD COLUMN IF NOT EXISTS "fileType" TEXT;
ALTER TABLE "ReconciliationFile" ADD COLUMN IF NOT EXISTS "storageType" TEXT DEFAULT 'database';
ALTER TABLE "ReconciliationFile" ADD COLUMN IF NOT EXISTS "storageKey" TEXT;
ALTER TABLE "ReconciliationFile" ADD COLUMN IF NOT EXISTS "downloadUrl" TEXT;
ALTER TABLE "ReconciliationFile" ADD COLUMN IF NOT EXISTS "checksum" TEXT;
ALTER TABLE "ReconciliationFile" ADD COLUMN IF NOT EXISTS "sizeBytes" INTEGER;
ALTER TABLE "ReconciliationFile" ADD COLUMN IF NOT EXISTS "status" TEXT DEFAULT 'ready';
ALTER TABLE "ReconciliationFile" ADD COLUMN IF NOT EXISTS "periodStart" TIMESTAMP(3);
ALTER TABLE "ReconciliationFile" ADD COLUMN IF NOT EXISTS "periodEnd" TIMESTAMP(3);
ALTER TABLE "ReconciliationFile" ADD COLUMN IF NOT EXISTS "generatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "ReconciliationFile" ADD COLUMN IF NOT EXISTS "generatedById" TEXT;
ALTER TABLE "ReconciliationFile" ADD COLUMN IF NOT EXISTS "metadata" JSONB DEFAULT '{}';
ALTER TABLE "ReconciliationFile" ADD COLUMN IF NOT EXISTS "content" TEXT;

-- Relax obsolete non-null columns from earlier local DDR-54 table shapes.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'FinancialPostingLedger' AND column_name = 'postingType') THEN
    ALTER TABLE "FinancialPostingLedger" ALTER COLUMN "postingType" DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ChannelCallbackJob' AND column_name = 'jobNo') THEN
    ALTER TABLE "ChannelCallbackJob" ALTER COLUMN "jobNo" DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ChannelCallbackJob' AND column_name = 'channelTransactionNo') THEN
    ALTER TABLE "ChannelCallbackJob" ALTER COLUMN "channelTransactionNo" DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ChannelCallbackJob' AND column_name = 'relatedType') THEN
    ALTER TABLE "ChannelCallbackJob" ALTER COLUMN "relatedType" DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ChannelCallbackJob' AND column_name = 'relatedId') THEN
    ALTER TABLE "ChannelCallbackJob" ALTER COLUMN "relatedId" DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ChannelCallbackJob' AND column_name = 'idempotencyKey') THEN
    ALTER TABLE "ChannelCallbackJob" ALTER COLUMN "idempotencyKey" DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ChannelCallbackJob' AND column_name = 'maxRetryCount') THEN
    ALTER TABLE "ChannelCallbackJob" ALTER COLUMN "maxRetryCount" DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ReconciliationFile' AND column_name = 'scope') THEN
    ALTER TABLE "ReconciliationFile" ALTER COLUMN "scope" DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ReconciliationFile' AND column_name = 'contentType') THEN
    ALTER TABLE "ReconciliationFile" ALTER COLUMN "contentType" DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ReconciliationFile' AND column_name = 'byteSize') THEN
    ALTER TABLE "ReconciliationFile" ALTER COLUMN "byteSize" DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ReconciliationFile' AND column_name = 'csvText') THEN
    ALTER TABLE "ReconciliationFile" ALTER COLUMN "csvText" DROP NOT NULL;
  END IF;
END $$;
-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "FinancialPostingLedger_postingNo_key" ON "FinancialPostingLedger"("postingNo");
CREATE UNIQUE INDEX IF NOT EXISTS "FinancialPostingLedger_sourceType_sourceId_glAccountCode_direction_key" ON "FinancialPostingLedger"("sourceType", "sourceId", "glAccountCode", "direction");
CREATE INDEX IF NOT EXISTS "FinancialPostingLedger_sourceType_sourceId_idx" ON "FinancialPostingLedger"("sourceType", "sourceId");
CREATE INDEX IF NOT EXISTS "FinancialPostingLedger_businessCategory_postedAt_idx" ON "FinancialPostingLedger"("businessCategory", "postedAt");
CREATE INDEX IF NOT EXISTS "FinancialPostingLedger_glAccountCode_postedAt_idx" ON "FinancialPostingLedger"("glAccountCode", "postedAt");
CREATE INDEX IF NOT EXISTS "FinancialPostingLedger_orderNo_postedAt_idx" ON "FinancialPostingLedger"("orderNo", "postedAt");
CREATE INDEX IF NOT EXISTS "FinancialPostingLedger_accountId_postedAt_idx" ON "FinancialPostingLedger"("accountId", "postedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "ChannelCallbackJob_channel_externalEventId_key" ON "ChannelCallbackJob"("channel", "externalEventId");
CREATE INDEX IF NOT EXISTS "ChannelCallbackJob_channel_businessType_createdAt_idx" ON "ChannelCallbackJob"("channel", "businessType", "createdAt");
CREATE INDEX IF NOT EXISTS "ChannelCallbackJob_processingStatus_nextRetryAt_idx" ON "ChannelCallbackJob"("processingStatus", "nextRetryAt");
CREATE INDEX IF NOT EXISTS "ChannelCallbackJob_signatureStatus_createdAt_idx" ON "ChannelCallbackJob"("signatureStatus", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "ReconciliationFile_fileNo_key" ON "ReconciliationFile"("fileNo");
CREATE INDEX IF NOT EXISTS "ReconciliationFile_channel_generatedAt_idx" ON "ReconciliationFile"("channel", "generatedAt");
CREATE INDEX IF NOT EXISTS "ReconciliationFile_status_generatedAt_idx" ON "ReconciliationFile"("status", "generatedAt");
CREATE INDEX IF NOT EXISTS "ReconciliationFile_periodStart_periodEnd_idx" ON "ReconciliationFile"("periodStart", "periodEnd");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "FinancialPostingLedger" ADD CONSTRAINT "FinancialPostingLedger_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "FinancialPostingLedger" ADD CONSTRAINT "FinancialPostingLedger_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "FinancialPostingLedger" ADD CONSTRAINT "FinancialPostingLedger_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "FinancialPostingLedger" ADD CONSTRAINT "FinancialPostingLedger_operatedById_fkey" FOREIGN KEY ("operatedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "ChannelCallbackJob" ADD CONSTRAINT "ChannelCallbackJob_operatedById_fkey" FOREIGN KEY ("operatedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "ReconciliationFile" ADD CONSTRAINT "ReconciliationFile_generatedById_fkey" FOREIGN KEY ("generatedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'FinancialPostingLedger' AND column_name = 'relatedType') THEN
    ALTER TABLE "FinancialPostingLedger" ALTER COLUMN "relatedType" DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'FinancialPostingLedger' AND column_name = 'relatedId') THEN
    ALTER TABLE "FinancialPostingLedger" ALTER COLUMN "relatedId" DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'FinancialPostingLedger' AND column_name = 'channel') THEN
    ALTER TABLE "FinancialPostingLedger" ALTER COLUMN "channel" DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'FinancialPostingLedger' AND column_name = 'idempotencyKey') THEN
    ALTER TABLE "FinancialPostingLedger" ALTER COLUMN "idempotencyKey" DROP NOT NULL;
  END IF;
END $$;