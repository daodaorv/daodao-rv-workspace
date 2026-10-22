ALTER TABLE "ServiceExecutorDirectoryType" ADD COLUMN IF NOT EXISTS "serviceType" TEXT;
UPDATE "ServiceExecutorDirectoryType" AS relation
SET "serviceType" = catalog."serviceCode"
FROM "ServiceCatalogItem" AS catalog
WHERE relation."serviceType" IS NULL
  AND relation."serviceCatalogItemId" = catalog."id";
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "ServiceExecutorDirectoryType" WHERE "serviceType" IS NULL) THEN
    RAISE EXCEPTION 'Service executor migration has unmapped service types';
  END IF;
END $$;
ALTER TABLE "ServiceExecutorDirectoryType" DROP CONSTRAINT IF EXISTS "ServiceExecutorDirectoryType_pkey";
ALTER TABLE "ServiceExecutorDirectoryType" ALTER COLUMN "serviceCatalogItemId" DROP NOT NULL;
ALTER TABLE "ServiceExecutorDirectoryType"
  ADD CONSTRAINT "ServiceExecutorDirectoryType_pkey" PRIMARY KEY ("executorDirectoryId", "serviceType");
