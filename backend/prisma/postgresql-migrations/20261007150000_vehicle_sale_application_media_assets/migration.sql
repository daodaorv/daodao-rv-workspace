ALTER TABLE "VehicleSaleApplication"
ADD COLUMN "imageAssetIds" JSONB NOT NULL DEFAULT '[]'::jsonb,
DROP COLUMN "imageUrls";
