INSERT INTO "VehicleMasterDataArchive" ("id", "source", "sourceId", "payload")
SELECT 'type:' || "id", 'vehicle_before_type_removal', "id", jsonb_build_object('type', "type")
FROM "Vehicle";
ALTER TABLE "Vehicle" DROP COLUMN "type";
