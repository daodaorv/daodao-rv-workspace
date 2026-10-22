-- AlterTable
ALTER TABLE "CampsiteBooking" ADD COLUMN     "attributionSnapshot" JSONB;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "attributionSnapshot" JSONB;

-- AlterTable
ALTER TABLE "TourBooking" ADD COLUMN     "attributionSnapshot" JSONB;
