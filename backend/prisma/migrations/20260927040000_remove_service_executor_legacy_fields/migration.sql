ALTER TABLE "ServiceExecutorDirectory"
  DROP CONSTRAINT IF EXISTS "ServiceExecutorDirectory_executorNo_key",
  DROP COLUMN IF EXISTS "executorNo",
  DROP COLUMN IF EXISTS "effectiveFrom",
  DROP COLUMN IF EXISTS "effectiveTo";
