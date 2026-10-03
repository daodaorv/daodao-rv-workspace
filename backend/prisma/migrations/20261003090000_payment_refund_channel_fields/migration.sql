ALTER TABLE "PaymentRefund" ADD COLUMN "provider" TEXT;
ALTER TABLE "PaymentRefund" ADD COLUMN "channelRefundNo" TEXT;
ALTER TABLE "PaymentRefund" ADD COLUMN "channelStatus" TEXT;
ALTER TABLE "PaymentRefund" ADD COLUMN "submittedAt" TIMESTAMP(3);
ALTER TABLE "PaymentRefund" ADD COLUMN "succeededAt" TIMESTAMP(3);
ALTER TABLE "PaymentRefund" ADD COLUMN "lastQueriedAt" TIMESTAMP(3);
ALTER TABLE "PaymentRefund" ADD COLUMN "notifyReceivedAt" TIMESTAMP(3);
CREATE INDEX "PaymentRefund_provider_channelStatus_updatedAt_idx" ON "PaymentRefund"("provider", "channelStatus", "updatedAt");
