-- AlterTable
ALTER TABLE "OrderIncidentVendorSettlementLedger"
ADD COLUMN "paidAmount" INTEGER,
ADD COLUMN "paymentMethod" TEXT,
ADD COLUMN "paymentReferenceNo" TEXT,
ADD COLUMN "paymentProofAttachments" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "paymentRemark" TEXT,
ADD COLUMN "paidAt" TIMESTAMP(3),
ADD COLUMN "paidById" TEXT;

-- CreateIndex
CREATE INDEX "OrderIncidentVendorSettlementLedger_status_paidAt_idx" ON "OrderIncidentVendorSettlementLedger"("status", "paidAt");
