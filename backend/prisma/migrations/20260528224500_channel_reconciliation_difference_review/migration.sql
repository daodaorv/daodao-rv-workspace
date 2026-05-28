ALTER TABLE "ChannelReconciliationDifference"
ADD COLUMN "reviewRemark" TEXT,
ADD COLUMN "reviewedById" TEXT,
ADD COLUMN "reviewedAt" TIMESTAMP(3);

CREATE INDEX "ChannelReconciliationDifference_reviewedById_reviewedAt_idx"
ON "ChannelReconciliationDifference"("reviewedById", "reviewedAt");
