ALTER TABLE "FileAsset" ADD COLUMN "relativePath" TEXT;
CREATE INDEX "FileAsset_relativePath_idx" ON "FileAsset"("relativePath");
