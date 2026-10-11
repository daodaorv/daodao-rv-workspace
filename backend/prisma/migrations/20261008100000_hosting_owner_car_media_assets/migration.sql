-- The repository is pre-operation and these URL based owner-car applications
-- have no production dependency. Remove the obsolete records before changing
-- the contract; no legacy URL is copied into the new private-media model.
-- FulfillmentTask references use ON DELETE CASCADE from the application.
DELETE FROM "FileAssetReference" WHERE "ownerType" = 'hosting_owner_car_application';
DELETE FROM "HostingOwnerCarApplication";

ALTER TABLE "HostingOwnerCarApplication"
  ADD COLUMN "licenseAssetId" TEXT NOT NULL,
  ADD COLUMN "photoAssetIds" JSONB NOT NULL DEFAULT '[]'::jsonb,
  DROP COLUMN "licenseImage",
  DROP COLUMN "photos";
