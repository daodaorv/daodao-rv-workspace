-- AlterTable
ALTER TABLE "SettlementBatch" ADD COLUMN     "paymentProofAssetIds" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "paymentReference" TEXT;

-- AlterTable
ALTER TABLE "SupplierSettlement" ADD COLUMN     "paymentProofAssetIds" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "paymentReference" TEXT;
