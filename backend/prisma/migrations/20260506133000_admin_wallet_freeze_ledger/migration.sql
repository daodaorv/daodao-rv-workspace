-- CreateTable
CREATE TABLE "WalletFreezeLedger" (
    "id" TEXT NOT NULL,
    "freezeNo" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "freezeType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "amount" INTEGER NOT NULL,
    "remainingAmount" INTEGER NOT NULL,
    "deductedAmount" INTEGER NOT NULL DEFAULT 0,
    "releasedAmount" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,
    "releaseReason" TEXT,
    "deductReason" TEXT,
    "relatedType" TEXT,
    "relatedId" TEXT,
    "operatedAt" TIMESTAMP(3),
    "operatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WalletFreezeLedger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WalletFreezeLedger_freezeNo_key" ON "WalletFreezeLedger"("freezeNo");

-- CreateIndex
CREATE INDEX "WalletFreezeLedger_accountId_status_createdAt_idx" ON "WalletFreezeLedger"("accountId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "WalletFreezeLedger_freezeType_status_createdAt_idx" ON "WalletFreezeLedger"("freezeType", "status", "createdAt");

-- CreateIndex
CREATE INDEX "WalletFreezeLedger_relatedType_relatedId_status_idx" ON "WalletFreezeLedger"("relatedType", "relatedId", "status");

-- CreateIndex
CREATE INDEX "WalletFreezeLedger_operatedById_operatedAt_idx" ON "WalletFreezeLedger"("operatedById", "operatedAt");

-- AddForeignKey
ALTER TABLE "WalletFreezeLedger" ADD CONSTRAINT "WalletFreezeLedger_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletFreezeLedger" ADD CONSTRAINT "WalletFreezeLedger_operatedById_fkey" FOREIGN KEY ("operatedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
