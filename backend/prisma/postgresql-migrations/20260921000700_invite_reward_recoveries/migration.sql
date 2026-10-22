CREATE TABLE "InviteRewardRecovery" (
  "id" TEXT NOT NULL,
  "rewardLedgerId" TEXT NOT NULL,
  "orderType" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "orderNo" TEXT NOT NULL,
  "refundReference" TEXT NOT NULL,
  "refundAmountCents" INTEGER NOT NULL,
  "orderPaidAmountCents" INTEGER NOT NULL,
  "rewardGrantedAmountCents" INTEGER NOT NULL,
  "recoverableAmountCents" INTEGER NOT NULL,
  "recoveredAmountCents" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'pending_recovery',
  "walletTransactionId" TEXT,
  "reason" TEXT NOT NULL,
  "createdById" TEXT,
  "reviewedById" TEXT,
  "recoveredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InviteRewardRecovery_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "InviteRewardRecovery_rewardLedgerId_refundReference_key" ON "InviteRewardRecovery"("rewardLedgerId", "refundReference");
CREATE UNIQUE INDEX "InviteRewardRecovery_walletTransactionId_key" ON "InviteRewardRecovery"("walletTransactionId");
CREATE INDEX "InviteRewardRecovery_status_createdAt_idx" ON "InviteRewardRecovery"("status", "createdAt");
CREATE INDEX "InviteRewardRecovery_orderType_orderId_idx" ON "InviteRewardRecovery"("orderType", "orderId");
CREATE INDEX "InviteRewardRecovery_rewardLedgerId_createdAt_idx" ON "InviteRewardRecovery"("rewardLedgerId", "createdAt");
ALTER TABLE "InviteRewardRecovery" ADD CONSTRAINT "InviteRewardRecovery_rewardLedgerId_fkey" FOREIGN KEY ("rewardLedgerId") REFERENCES "InviteRewardLedger"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InviteRewardRecovery" ADD CONSTRAINT "InviteRewardRecovery_walletTransactionId_fkey" FOREIGN KEY ("walletTransactionId") REFERENCES "WalletTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
