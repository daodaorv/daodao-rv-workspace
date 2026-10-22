-- Owner-car applications now persist signed documents as private FileAsset references
-- and assetSnapshot IDs. The URL columns were an obsolete pre-operation contract.
ALTER TABLE "HostingOwnerCarApplication"
  DROP COLUMN "contractFileUrl",
  DROP COLUMN "signatureAssetUrl";
