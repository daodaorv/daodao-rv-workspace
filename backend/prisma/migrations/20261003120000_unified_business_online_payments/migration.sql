CREATE TABLE "BusinessOnlinePayment" (
  "id" TEXT NOT NULL,
  "paymentNo" TEXT NOT NULL,
  "businessType" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "paymentParams" JSONB,
  "channelTransactionId" TEXT,
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BusinessOnlinePayment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BusinessOnlinePayment_paymentNo_key" ON "BusinessOnlinePayment"("paymentNo");
CREATE INDEX "BusinessOnlinePayment_businessType_businessId_createdAt_idx" ON "BusinessOnlinePayment"("businessType", "businessId", "createdAt");
CREATE INDEX "BusinessOnlinePayment_accountId_createdAt_idx" ON "BusinessOnlinePayment"("accountId", "createdAt");
CREATE INDEX "BusinessOnlinePayment_provider_status_createdAt_idx" ON "BusinessOnlinePayment"("provider", "status", "createdAt");
CREATE UNIQUE INDEX "BusinessOnlinePayment_provider_channelTransactionId_key" ON "BusinessOnlinePayment"("provider", "channelTransactionId") WHERE "channelTransactionId" IS NOT NULL;
CREATE UNIQUE INDEX "BusinessOnlinePayment_live_business_key" ON "BusinessOnlinePayment"("businessType", "businessId") WHERE "status" IN ('pending', 'success');
ALTER TABLE "BusinessOnlinePayment" ADD CONSTRAINT "BusinessOnlinePayment_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "BusinessOnlineRefund" (
  "id" TEXT NOT NULL,
  "refundNo" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "businessType" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "metadata" JSONB,
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  "channelRefundNo" TEXT,
  "failureCode" TEXT,
  "failureMessage" TEXT,
  "submittedAt" TIMESTAMP(3),
  "succeededAt" TIMESTAMP(3),
  "notifyReceivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BusinessOnlineRefund_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BusinessOnlineRefund_refundNo_key" ON "BusinessOnlineRefund"("refundNo");
CREATE UNIQUE INDEX "BusinessOnlineRefund_idempotencyKey_key" ON "BusinessOnlineRefund"("idempotencyKey");
CREATE INDEX "BusinessOnlineRefund_paymentId_createdAt_idx" ON "BusinessOnlineRefund"("paymentId", "createdAt");
CREATE INDEX "BusinessOnlineRefund_businessType_businessId_status_createdAt_idx" ON "BusinessOnlineRefund"("businessType", "businessId", "status", "createdAt");
CREATE INDEX "BusinessOnlineRefund_provider_status_createdAt_idx" ON "BusinessOnlineRefund"("provider", "status", "createdAt");
ALTER TABLE "BusinessOnlineRefund" ADD CONSTRAINT "BusinessOnlineRefund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "BusinessOnlinePayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BusinessOnlineRefund" ADD CONSTRAINT "BusinessOnlineRefund_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
