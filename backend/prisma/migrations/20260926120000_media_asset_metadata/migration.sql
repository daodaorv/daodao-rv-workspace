ALTER TABLE "FileAsset" ADD COLUMN "storageProvider" TEXT NOT NULL DEFAULT 'local';
ALTER TABLE "FileAsset" ADD COLUMN "mirrorStatus" TEXT NOT NULL DEFAULT 'not_configured';
ALTER TABLE "FileAsset" ADD COLUMN "objectKey" TEXT;
CREATE INDEX "FileAsset_kind_createdAt_idx" ON "FileAsset"("kind", "createdAt");
CREATE INDEX "FileAsset_mirrorStatus_createdAt_idx" ON "FileAsset"("mirrorStatus", "createdAt");
CREATE TABLE "FileAssetReference" (
  "id" TEXT NOT NULL,
  "assetId" TEXT NOT NULL,
  "ownerType" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "field" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FileAssetReference_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FileAssetReference_assetId_ownerType_ownerId_field_key" ON "FileAssetReference"("assetId", "ownerType", "ownerId", "field");
CREATE INDEX "FileAssetReference_ownerType_ownerId_idx" ON "FileAssetReference"("ownerType", "ownerId");
ALTER TABLE "FileAssetReference" ADD CONSTRAINT "FileAssetReference_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "FileAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
