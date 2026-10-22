CREATE TABLE "WalletTransfer" (
  "id" TEXT NOT NULL,
  "transferNo" TEXT NOT NULL,
  "withdrawalId" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "provider" TEXT NOT NULL DEFAULT 'wechat',
  "openId" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  "channelBillNo" TEXT,
  "packageInfo" TEXT,
  "failureMessage" TEXT,
  "notifyReceivedAt" TIMESTAMP(3),
  "succeededAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WalletTransfer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WalletTransfer_transferNo_key" ON "WalletTransfer"("transferNo");
CREATE UNIQUE INDEX "WalletTransfer_withdrawalId_key" ON "WalletTransfer"("withdrawalId");
CREATE INDEX "WalletTransfer_accountId_status_createdAt_idx" ON "WalletTransfer"("accountId", "status", "createdAt");
CREATE INDEX "WalletTransfer_status_createdAt_idx" ON "WalletTransfer"("status", "createdAt");
ALTER TABLE "WalletTransfer" ADD CONSTRAINT "WalletTransfer_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WalletTransfer" ADD CONSTRAINT "WalletTransfer_withdrawalId_fkey" FOREIGN KEY ("withdrawalId") REFERENCES "WalletWithdrawal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
