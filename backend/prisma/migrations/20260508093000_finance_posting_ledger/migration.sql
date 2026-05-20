-- CreateTable
CREATE TABLE "FinancialPostingLedger" (
    "id" TEXT NOT NULL,
    "postingNo" TEXT NOT NULL,
    "postingType" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'posted',
    "amount" INTEGER NOT NULL,
    "accountId" TEXT,
    "orderId" TEXT,
    "orderNo" TEXT,
    "relatedType" TEXT NOT NULL,
    "relatedId" TEXT NOT NULL,
    "channel" TEXT,
    "channelTransactionNo" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "callbackPayload" JSONB,
    "metadata" JSONB,
    "postedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancialPostingLedger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinancialPostingLedger_postingNo_key" ON "FinancialPostingLedger"("postingNo");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialPostingLedger_idempotencyKey_key" ON "FinancialPostingLedger"("idempotencyKey");

-- CreateIndex
CREATE INDEX "FinancialPostingLedger_postingType_status_createdAt_idx" ON "FinancialPostingLedger"("postingType", "status", "createdAt");

-- CreateIndex
CREATE INDEX "FinancialPostingLedger_accountId_createdAt_idx" ON "FinancialPostingLedger"("accountId", "createdAt");

-- CreateIndex
CREATE INDEX "FinancialPostingLedger_orderNo_createdAt_idx" ON "FinancialPostingLedger"("orderNo", "createdAt");

-- CreateIndex
CREATE INDEX "FinancialPostingLedger_relatedType_relatedId_createdAt_idx" ON "FinancialPostingLedger"("relatedType", "relatedId", "createdAt");

-- CreateIndex
CREATE INDEX "FinancialPostingLedger_channel_channelTransactionNo_idx" ON "FinancialPostingLedger"("channel", "channelTransactionNo");