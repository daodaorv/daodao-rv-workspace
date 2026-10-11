-- User avatars now reference validated public OSS assets. Historical URL values
-- are intentionally discarded because this project has no production avatar
-- dependency and the new contract does not retain a URL compatibility field.
ALTER TABLE "Account" ADD COLUMN "avatarAssetId" TEXT;

CREATE UNIQUE INDEX "Account_avatarAssetId_key" ON "Account"("avatarAssetId");

ALTER TABLE "Account" ADD CONSTRAINT "Account_avatarAssetId_fkey"
  FOREIGN KEY ("avatarAssetId") REFERENCES "FileAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Account" DROP COLUMN "avatar";
