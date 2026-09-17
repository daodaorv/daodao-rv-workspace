ALTER TABLE "FulfillmentTaskLog"
ADD COLUMN "operatorSource" TEXT,
ADD COLUMN "previousStatus" TEXT,
ADD COLUMN "nextStatus" TEXT,
ADD COLUMN "completionSummary" TEXT,
ADD COLUMN "attachmentCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "sensitiveOverride" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "metadata" JSONB;

CREATE INDEX "FulfillmentTaskLog_operatorSource_createdAt_idx"
ON "FulfillmentTaskLog"("operatorSource", "createdAt");
