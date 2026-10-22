ALTER TABLE "ServiceExecutorDirectoryType" ADD COLUMN IF NOT EXISTS "serviceType" TEXT;
UPDATE "ServiceExecutorDirectoryType" rel SET "serviceType" = c."serviceCode" FROM "ServiceCatalogItem" c WHERE rel."serviceType" IS NULL AND rel."serviceCatalogItemId" = c."id";
