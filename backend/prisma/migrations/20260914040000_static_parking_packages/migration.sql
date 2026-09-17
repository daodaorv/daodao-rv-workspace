ALTER TABLE "StaticParkingPlan"
ADD COLUMN "parkingType" TEXT NOT NULL DEFAULT 'outdoor',
ADD COLUMN "vehicleType" TEXT NOT NULL DEFAULT '房车',
ADD COLUMN "months" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "packageFee" INTEGER NOT NULL DEFAULT 0;
UPDATE "StaticParkingPlan" SET "parkingType" = CASE WHEN "code" = 'indoor' THEN 'indoor' ELSE 'outdoor' END, "packageFee" = "monthlyFee";
ALTER TABLE "StaticParkingPlan" ADD CONSTRAINT "StaticParkingPlan_package_valid" CHECK ("months" IN (1,3,12) AND "packageFee" >= 0 AND "parkingType" IN ('indoor','outdoor'));
