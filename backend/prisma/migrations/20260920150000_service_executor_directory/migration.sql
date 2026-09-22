CREATE TABLE "ServiceExecutorDirectory" (
  "id" TEXT NOT NULL,
  "executorNo" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "subjectType" TEXT NOT NULL DEFAULT 'account',
  "accountId" TEXT,
  "partnerId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'active',
  "effectiveFrom" TIMESTAMP(3),
  "effectiveTo" TIMESTAMP(3),
  "remark" TEXT NOT NULL DEFAULT '',
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ServiceExecutorDirectory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ServiceExecutorDirectory_executorNo_key" ON "ServiceExecutorDirectory"("executorNo");
CREATE INDEX "ServiceExecutorDirectory_status_name_idx" ON "ServiceExecutorDirectory"("status", "name");
CREATE INDEX "ServiceExecutorDirectory_accountId_status_idx" ON "ServiceExecutorDirectory"("accountId", "status");
CREATE INDEX "ServiceExecutorDirectory_partnerId_status_idx" ON "ServiceExecutorDirectory"("partnerId", "status");
CREATE TABLE "ServiceExecutorDirectoryType" ("executorDirectoryId" TEXT NOT NULL, "serviceType" TEXT NOT NULL, CONSTRAINT "ServiceExecutorDirectoryType_pkey" PRIMARY KEY ("executorDirectoryId", "serviceType"));
CREATE INDEX "ServiceExecutorDirectoryType_serviceType_idx" ON "ServiceExecutorDirectoryType"("serviceType");
CREATE TABLE "ServiceExecutorDirectoryStore" ("executorDirectoryId" TEXT NOT NULL, "storeId" TEXT NOT NULL, CONSTRAINT "ServiceExecutorDirectoryStore_pkey" PRIMARY KEY ("executorDirectoryId", "storeId"));
CREATE INDEX "ServiceExecutorDirectoryStore_storeId_idx" ON "ServiceExecutorDirectoryStore"("storeId");
ALTER TABLE "ServiceWorkOrder" ADD COLUMN "executorDirectoryId" TEXT;
CREATE INDEX "ServiceWorkOrder_executorDirectoryId_status_createdAt_idx" ON "ServiceWorkOrder"("executorDirectoryId", "status", "createdAt");
ALTER TABLE "ServiceExecutorDirectory" ADD CONSTRAINT "ServiceExecutorDirectory_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ServiceExecutorDirectory" ADD CONSTRAINT "ServiceExecutorDirectory_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "CooperationPartner"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ServiceExecutorDirectoryType" ADD CONSTRAINT "ServiceExecutorDirectoryType_executorDirectoryId_fkey" FOREIGN KEY ("executorDirectoryId") REFERENCES "ServiceExecutorDirectory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceExecutorDirectoryStore" ADD CONSTRAINT "ServiceExecutorDirectoryStore_executorDirectoryId_fkey" FOREIGN KEY ("executorDirectoryId") REFERENCES "ServiceExecutorDirectory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceExecutorDirectoryStore" ADD CONSTRAINT "ServiceExecutorDirectoryStore_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceWorkOrder" ADD CONSTRAINT "ServiceWorkOrder_executorDirectoryId_fkey" FOREIGN KEY ("executorDirectoryId") REFERENCES "ServiceExecutorDirectory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
