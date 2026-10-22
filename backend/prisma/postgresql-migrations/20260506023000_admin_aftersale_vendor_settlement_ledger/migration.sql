-- CreateTable
CREATE TABLE "OrderIncidentVendorSettlementLedger" (
    "id" TEXT NOT NULL,
    "settlementNo" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "expenseNo" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "reportNo" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "operationRecordId" TEXT,
    "expenseType" TEXT NOT NULL,
    "vendorName" TEXT NOT NULL,
    "invoiceNo" TEXT,
    "payableAmount" INTEGER NOT NULL,
    "taxAmount" INTEGER NOT NULL DEFAULT 0,
    "payeeAccountName" TEXT,
    "payeeAccountNo" TEXT,
    "payeeBankName" TEXT,
    "plannedPayAt" TIMESTAMP(3),
    "settlementRemark" TEXT,
    "attachments" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "settledAt" TIMESTAMP(3),
    "operatedAt" TIMESTAMP(3),
    "operatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderIncidentVendorSettlementLedger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrderIncidentVendorSettlementLedger_settlementNo_key" ON "OrderIncidentVendorSettlementLedger"("settlementNo");

-- CreateIndex
CREATE UNIQUE INDEX "OrderIncidentVendorSettlementLedger_expenseId_key" ON "OrderIncidentVendorSettlementLedger"("expenseId");

-- CreateIndex
CREATE INDEX "OrderIncidentVendorSettlementLedger_incidentId_createdAt_idx" ON "OrderIncidentVendorSettlementLedger"("incidentId", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentVendorSettlementLedger_orderId_createdAt_idx" ON "OrderIncidentVendorSettlementLedger"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentVendorSettlementLedger_orderNo_createdAt_idx" ON "OrderIncidentVendorSettlementLedger"("orderNo", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentVendorSettlementLedger_accountId_status_createdAt_idx" ON "OrderIncidentVendorSettlementLedger"("accountId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentVendorSettlementLedger_expenseType_status_createdAt_idx" ON "OrderIncidentVendorSettlementLedger"("expenseType", "status", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentVendorSettlementLedger_vendorName_status_createdAt_idx" ON "OrderIncidentVendorSettlementLedger"("vendorName", "status", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentVendorSettlementLedger_operationRecordId_createdAt_idx" ON "OrderIncidentVendorSettlementLedger"("operationRecordId", "createdAt");

-- AddForeignKey
ALTER TABLE "OrderIncidentVendorSettlementLedger" ADD CONSTRAINT "OrderIncidentVendorSettlementLedger_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "OrderIncidentExpenseReview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIncidentVendorSettlementLedger" ADD CONSTRAINT "OrderIncidentVendorSettlementLedger_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "OrderIncidentReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIncidentVendorSettlementLedger" ADD CONSTRAINT "OrderIncidentVendorSettlementLedger_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIncidentVendorSettlementLedger" ADD CONSTRAINT "OrderIncidentVendorSettlementLedger_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIncidentVendorSettlementLedger" ADD CONSTRAINT "OrderIncidentVendorSettlementLedger_operationRecordId_fkey" FOREIGN KEY ("operationRecordId") REFERENCES "VehicleOperationRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIncidentVendorSettlementLedger" ADD CONSTRAINT "OrderIncidentVendorSettlementLedger_operatedById_fkey" FOREIGN KEY ("operatedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
