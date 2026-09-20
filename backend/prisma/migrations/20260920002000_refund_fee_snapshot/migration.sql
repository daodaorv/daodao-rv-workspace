ALTER TABLE "PaymentRefund"
  ADD COLUMN "refundFeeSnapshot" JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN "commissionableAmount" INTEGER,
  ADD COLUMN "commissionReviewStatus" TEXT NOT NULL DEFAULT 'pending';

CREATE INDEX "PaymentRefund_commissionReviewStatus_createdAt_idx"
  ON "PaymentRefund"("commissionReviewStatus", "createdAt");
