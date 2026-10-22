DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "ServiceExecutorDirectoryType"
    WHERE "serviceCatalogItemId" IS NULL
  ) THEN
    RAISE EXCEPTION 'Service executor migration has null service catalog references';
  END IF;

END $$;

DELETE FROM "ServiceExecutorDirectoryType" AS duplicate
WHERE duplicate.ctid IN (
  SELECT duplicate_ctid
  FROM (
    SELECT
      ctid AS duplicate_ctid,
      ROW_NUMBER() OVER (
        PARTITION BY "executorDirectoryId", "serviceCatalogItemId"
        ORDER BY ctid
      ) AS relation_rank
    FROM "ServiceExecutorDirectoryType"
  ) ranked
  WHERE ranked.relation_rank > 1
);

ALTER TABLE "ServiceExecutorDirectoryType"
  DROP CONSTRAINT IF EXISTS "ServiceExecutorDirectoryType_pkey";
ALTER TABLE "ServiceExecutorDirectoryType"
  DROP CONSTRAINT IF EXISTS "ServiceExecutorDirectoryType_serviceCatalogItemId_fkey";
ALTER TABLE "ServiceExecutorDirectoryType"
  ALTER COLUMN "serviceCatalogItemId" SET NOT NULL;
ALTER TABLE "ServiceExecutorDirectoryType"
  ADD CONSTRAINT "ServiceExecutorDirectoryType_pkey"
  PRIMARY KEY ("executorDirectoryId", "serviceCatalogItemId");
ALTER TABLE "ServiceExecutorDirectoryType"
  ADD CONSTRAINT "ServiceExecutorDirectoryType_serviceCatalogItemId_fkey"
  FOREIGN KEY ("serviceCatalogItemId") REFERENCES "ServiceCatalogItem"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ServiceExecutorDirectoryType"
  DROP COLUMN "serviceType";
