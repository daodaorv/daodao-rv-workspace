-- CreateTable
CREATE TABLE "OrderIncidentExpenseReview" (
    "id" TEXT NOT NULL,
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
    "amount" INTEGER NOT NULL,
    "taxAmount" INTEGER NOT NULL DEFAULT 0,
    "description" TEXT,
    "attachments" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewRemark" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderIncidentExpenseReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrderIncidentExpenseReview_expenseNo_key" ON "OrderIncidentExpenseReview"("expenseNo");

-- CreateIndex
CREATE INDEX "OrderIncidentExpenseReview_incidentId_createdAt_idx" ON "OrderIncidentExpenseReview"("incidentId", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentExpenseReview_orderId_createdAt_idx" ON "OrderIncidentExpenseReview"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentExpenseReview_orderNo_createdAt_idx" ON "OrderIncidentExpenseReview"("orderNo", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentExpenseReview_accountId_status_createdAt_idx" ON "OrderIncidentExpenseReview"("accountId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentExpenseReview_expenseType_status_createdAt_idx" ON "OrderIncidentExpenseReview"("expenseType", "status", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentExpenseReview_vendorName_createdAt_idx" ON "OrderIncidentExpenseReview"("vendorName", "createdAt");

-- CreateIndex
CREATE INDEX "OrderIncidentExpenseReview_operationRecordId_createdAt_idx" ON "OrderIncidentExpenseReview"("operationRecordId", "createdAt");

-- AddForeignKey
ALTER TABLE "OrderIncidentExpenseReview" ADD CONSTRAINT "OrderIncidentExpenseReview_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "OrderIncidentReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIncidentExpenseReview" ADD CONSTRAINT "OrderIncidentExpenseReview_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIncidentExpenseReview" ADD CONSTRAINT "OrderIncidentExpenseReview_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIncidentExpenseReview" ADD CONSTRAINT "OrderIncidentExpenseReview_operationRecordId_fkey" FOREIGN KEY ("operationRecordId") REFERENCES "VehicleOperationRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIncidentExpenseReview" ADD CONSTRAINT "OrderIncidentExpenseReview_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
