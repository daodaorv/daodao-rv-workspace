INSERT INTO "VehicleMasterDataArchive" ("id", "source", "sourceId", "payload")
SELECT 'price:' || "id", 'vehicle_before_price_cutover', "id", to_jsonb(v) FROM "Vehicle" v;
-- Values previously populated by the new intake must not be replaced by the obsolete field.
UPDATE "Vehicle" SET "rentalBasePriceCents" = "dailyPrice" WHERE "rentalBasePriceCents" IS NULL;
ALTER TABLE "Vehicle" ALTER COLUMN "rentalBasePriceCents" SET NOT NULL;
ALTER TABLE "Vehicle" DROP COLUMN "dailyPrice";
