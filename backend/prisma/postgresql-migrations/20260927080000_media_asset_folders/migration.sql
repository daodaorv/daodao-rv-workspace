CREATE TABLE "MediaAssetFolder" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MediaAssetFolder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MediaAssetFolder_name_key" ON "MediaAssetFolder"("name");
ALTER TABLE "FileAsset" ADD COLUMN "folderId" TEXT;
CREATE INDEX "FileAsset_folderId_createdAt_idx" ON "FileAsset"("folderId", "createdAt");
ALTER TABLE "FileAsset" ADD CONSTRAINT "FileAsset_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "MediaAssetFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
