-- AlterTable
ALTER TABLE "SupplierSettlement" ADD COLUMN     "batchId" TEXT;

-- AlterTable
ALTER TABLE "VehicleTransferRecord" ADD COLUMN     "batchId" TEXT;

-- CreateTable
CREATE TABLE "SettlementBatch" (
    "id" TEXT NOT NULL,
    "batchNo" TEXT NOT NULL,
    "batchType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "totalCents" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SettlementBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SettlementBatch_batchNo_key" ON "SettlementBatch"("batchNo");

-- CreateIndex
CREATE INDEX "SettlementBatch_batchType_status_createdAt_idx" ON "SettlementBatch"("batchType", "status", "createdAt");

-- AddForeignKey
ALTER TABLE "VehicleTransferRecord" ADD CONSTRAINT "VehicleTransferRecord_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "SettlementBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierSettlement" ADD CONSTRAINT "SupplierSettlement_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "SettlementBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
