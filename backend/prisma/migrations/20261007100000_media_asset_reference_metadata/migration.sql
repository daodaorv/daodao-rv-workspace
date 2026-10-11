ALTER TABLE "FileAssetReference"
  ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'attachment',
  ADD COLUMN "sort" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'public';

DROP INDEX "FileAssetReference_assetId_ownerType_ownerId_field_key";
CREATE UNIQUE INDEX "FileAssetReference_assetId_ownerType_ownerId_field_purpose_key"
  ON "FileAssetReference"("assetId", "ownerType", "ownerId", "field", "purpose");

CREATE INDEX "FileAssetReference_ownerType_ownerId_field_sort_idx"
  ON "FileAssetReference"("ownerType", "ownerId", "field", "sort");
