ALTER TABLE "ChannelReconciliationDifference"
ADD COLUMN "adjustmentPostingId" TEXT,
ADD COLUMN "adjustmentPostingNo" TEXT,
ADD COLUMN "adjustmentRemark" TEXT,
ADD COLUMN "adjustedById" TEXT,
ADD COLUMN "adjustedAt" TIMESTAMP(3);

CREATE INDEX "ChannelReconciliationDifference_adjustmentPostingId_idx"
ON "ChannelReconciliationDifference"("adjustmentPostingId");

CREATE INDEX "ChannelReconciliationDifference_adjustedById_adjustedAt_idx"
ON "ChannelReconciliationDifference"("adjustedById", "adjustedAt");
