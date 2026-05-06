-- AlterTable
ALTER TABLE "Store"
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN "serviceArea" JSONB;

-- CreateTable
CREATE TABLE "StoreOperationLog" (
  "id" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "operatorId" TEXT,
  "reason" TEXT,
  "before" JSONB,
  "after" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "StoreOperationLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Store_cityId_status_idx" ON "Store"("cityId", "status");

-- CreateIndex
CREATE INDEX "StoreOperationLog_storeId_createdAt_idx" ON "StoreOperationLog"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "StoreOperationLog_action_createdAt_idx" ON "StoreOperationLog"("action", "createdAt");

-- AddForeignKey
ALTER TABLE "StoreOperationLog"
  ADD CONSTRAINT "StoreOperationLog_storeId_fkey"
  FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
