UPDATE "ServiceExecutorDirectoryType" AS relation
SET "serviceCatalogItemId" = catalog."id"
FROM "ServiceCatalogItem" AS catalog
WHERE relation."serviceCatalogItemId" IS NULL
  AND relation."serviceType" = catalog."serviceCode";

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "ServiceExecutorDirectoryType" WHERE "serviceCatalogItemId" IS NULL) THEN
    RAISE EXCEPTION 'Service executor migration has unmapped service types';
  END IF;
END $$;

ALTER TABLE "ServiceExecutorDirectoryType"
  DROP CONSTRAINT "ServiceExecutorDirectoryType_pkey";
ALTER TABLE "ServiceExecutorDirectoryType"
  ALTER COLUMN "serviceCatalogItemId" DROP NOT NULL;
ALTER TABLE "ServiceExecutorDirectoryType"
  ADD CONSTRAINT "ServiceExecutorDirectoryType_pkey" PRIMARY KEY ("executorDirectoryId", "serviceType");
