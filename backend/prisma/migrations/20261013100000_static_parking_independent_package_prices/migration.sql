DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "StaticParkingPlan" WHERE "packageFee" <= 0) THEN
    RAISE EXCEPTION 'StaticParkingPlan contains non-positive packageFee; resolve data before migration';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "StaticParkingPlan"
    GROUP BY "parkingType", "vehicleType", "months"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'StaticParkingPlan contains duplicate parkingType/vehicleType/months combinations; resolve data before migration';
  END IF;
END $$;

CREATE UNIQUE INDEX "StaticParkingPlan_parkingType_vehicleType_months_key" ON "StaticParkingPlan"("parkingType", "vehicleType", "months");

ALTER TABLE "StaticParkingPlan"
  ALTER COLUMN "packageFee" DROP DEFAULT,
  ADD CONSTRAINT "StaticParkingPlan_packageFee_positive" CHECK ("packageFee" > 0);

ALTER TABLE "StaticParkingPlan"
  DROP COLUMN "baseMonthlyFee",
  DROP COLUMN "vehicleMultiplierBps",
  DROP COLUMN "periodDiscountBps",
  DROP COLUMN "monthlyFee";
