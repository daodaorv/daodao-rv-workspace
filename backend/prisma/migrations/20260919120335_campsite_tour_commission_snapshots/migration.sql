-- AlterTable
ALTER TABLE "CampsiteBooking" ADD COLUMN     "commissionFeeSnapshot" JSONB,
ADD COLUMN     "commissionPlanId" TEXT,
ADD COLUMN     "commissionPlanVersion" INTEGER;

-- AlterTable
ALTER TABLE "TourBooking" ADD COLUMN     "commissionFeeSnapshot" JSONB,
ADD COLUMN     "commissionPlanId" TEXT,
ADD COLUMN     "commissionPlanVersion" INTEGER;
