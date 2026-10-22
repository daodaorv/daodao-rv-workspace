-- Preserve every original catalog field as immutable migration evidence before removing the erroneous entity.
CREATE TABLE "VehicleMasterDataArchive" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "source" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "archivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "VehicleMasterDataArchive_source_sourceId_key" ON "VehicleMasterDataArchive"("source", "sourceId");
INSERT INTO "VehicleMasterDataArchive" ("id", "source", "sourceId", "payload")
SELECT 'catalog:' || "id", 'vehicle_model_catalog', "id", to_jsonb(c) FROM "VehicleModelCatalog" c;
INSERT INTO "VehicleMasterDataArchive" ("id", "source", "sourceId", "payload")
SELECT 'vehicle:' || "id", 'vehicle_before_catalog_removal', "id", to_jsonb(v) FROM "Vehicle" v;

INSERT INTO "BrandModelProfile" ("id", "brand", "model", "vehicleType", "images", "seats", "beds", "dimensions", "fuelType", "transmission", "features", "description", "status", "createdAt", "updatedAt")
SELECT 'catalog_brand_' || c."id", c."brand", c."model", c."type",
  CASE WHEN jsonb_array_length(c."images") > 0 THEN c."images" WHEN c."image" <> '' THEN jsonb_build_array(c."image") ELSE '[]'::jsonb END,
  c."seats", c."beds", '{}'::jsonb, c."fuelType", c."transmission", c."features", c."description", c."status", c."createdAt", c."updatedAt"
FROM "VehicleModelCatalog" c;
UPDATE "Vehicle" SET "brandModelProfileId" = 'catalog_brand_' || "modelCatalogId"
WHERE "brandModelProfileId" IS NULL AND "modelCatalogId" IS NOT NULL;
ALTER TABLE "Vehicle" DROP CONSTRAINT "Vehicle_modelCatalogId_fkey";
DROP INDEX "Vehicle_modelCatalogId_idx";
ALTER TABLE "Vehicle" DROP COLUMN "modelCatalogId";
DROP TABLE "VehicleModelCatalog";
