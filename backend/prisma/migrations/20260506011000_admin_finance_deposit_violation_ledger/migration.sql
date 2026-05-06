-- CreateTable
CREATE TABLE "OrderGuaranteeLedger" (
    "id" TEXT NOT NULL,
    "guaranteeNo" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "guaranteeType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'frozen',
    "amount" INTEGER NOT NULL,
    "frozenAmount" INTEGER NOT NULL,
    "deductedAmount" INTEGER NOT NULL DEFAULT 0,
    "releasedAmount" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,
    "operationRemark" TEXT,
    "operatedAt" TIMESTAMP(3),
    "operatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderGuaranteeLedger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrderGuaranteeLedger_guaranteeNo_key" ON "OrderGuaranteeLedger"("guaranteeNo");

-- CreateIndex
CREATE INDEX "OrderGuaranteeLedger_orderId_createdAt_idx" ON "OrderGuaranteeLedger"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "OrderGuaranteeLedger_orderNo_createdAt_idx" ON "OrderGuaranteeLedger"("orderNo", "createdAt");

-- CreateIndex
CREATE INDEX "OrderGuaranteeLedger_accountId_status_createdAt_idx" ON "OrderGuaranteeLedger"("accountId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "OrderGuaranteeLedger_guaranteeType_status_createdAt_idx" ON "OrderGuaranteeLedger"("guaranteeType", "status", "createdAt");

-- AddForeignKey
ALTER TABLE "OrderGuaranteeLedger" ADD CONSTRAINT "OrderGuaranteeLedger_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderGuaranteeLedger" ADD CONSTRAINT "OrderGuaranteeLedger_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderGuaranteeLedger" ADD CONSTRAINT "OrderGuaranteeLedger_operatedById_fkey" FOREIGN KEY ("operatedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
