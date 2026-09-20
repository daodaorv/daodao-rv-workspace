-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "commissionFeeSnapshot" JSONB,
ADD COLUMN     "commissionFrozenAt" TIMESTAMP(3),
ADD COLUMN     "commissionPlanId" TEXT,
ADD COLUMN     "commissionPlanVersion" INTEGER;
