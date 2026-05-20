CREATE TABLE "MembershipOrder" (
  "id" TEXT NOT NULL,
  "orderNo" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "packageId" TEXT NOT NULL,
  "orderType" TEXT NOT NULL,
  "paymentMethod" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "autoRenew" BOOLEAN NOT NULL DEFAULT false,
  "status" TEXT NOT NULL DEFAULT 'paid',
  "statusText" TEXT NOT NULL DEFAULT '已支付',
  "paidAt" TIMESTAMP(3),
  "activatedAt" TIMESTAMP(3),
  "refundedAt" TIMESTAMP(3),
  "source" TEXT NOT NULL DEFAULT 'miniprogram',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MembershipOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MembershipRefund" (
  "id" TEXT NOT NULL,
  "refundNo" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "orderNo" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "statusText" TEXT NOT NULL DEFAULT '待审核',
  "reviewRemark" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MembershipRefund_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MembershipGrowthLedger" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "sourceType" TEXT NOT NULL,
  "sourceId" TEXT,
  "points" INTEGER NOT NULL,
  "balanceAfter" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "operatorId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MembershipGrowthLedger_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MembershipOrder_orderNo_key" ON "MembershipOrder"("orderNo");
CREATE INDEX "MembershipOrder_accountId_createdAt_idx" ON "MembershipOrder"("accountId", "createdAt");
CREATE INDEX "MembershipOrder_packageId_createdAt_idx" ON "MembershipOrder"("packageId", "createdAt");
CREATE INDEX "MembershipOrder_status_createdAt_idx" ON "MembershipOrder"("status", "createdAt");
CREATE INDEX "MembershipOrder_orderType_createdAt_idx" ON "MembershipOrder"("orderType", "createdAt");
CREATE UNIQUE INDEX "MembershipRefund_refundNo_key" ON "MembershipRefund"("refundNo");
CREATE INDEX "MembershipRefund_orderId_createdAt_idx" ON "MembershipRefund"("orderId", "createdAt");
CREATE INDEX "MembershipRefund_accountId_status_createdAt_idx" ON "MembershipRefund"("accountId", "status", "createdAt");
CREATE INDEX "MembershipRefund_status_createdAt_idx" ON "MembershipRefund"("status", "createdAt");
CREATE INDEX "MembershipGrowthLedger_accountId_createdAt_idx" ON "MembershipGrowthLedger"("accountId", "createdAt");
CREATE INDEX "MembershipGrowthLedger_eventType_createdAt_idx" ON "MembershipGrowthLedger"("eventType", "createdAt");
CREATE INDEX "MembershipGrowthLedger_sourceType_sourceId_idx" ON "MembershipGrowthLedger"("sourceType", "sourceId");
CREATE INDEX "MembershipGrowthLedger_operatorId_createdAt_idx" ON "MembershipGrowthLedger"("operatorId", "createdAt");

ALTER TABLE "MembershipOrder" ADD CONSTRAINT "MembershipOrder_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipOrder" ADD CONSTRAINT "MembershipOrder_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "MembershipPackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MembershipRefund" ADD CONSTRAINT "MembershipRefund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MembershipOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipRefund" ADD CONSTRAINT "MembershipRefund_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipRefund" ADD CONSTRAINT "MembershipRefund_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MembershipGrowthLedger" ADD CONSTRAINT "MembershipGrowthLedger_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipGrowthLedger" ADD CONSTRAINT "MembershipGrowthLedger_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;