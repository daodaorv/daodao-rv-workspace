CREATE TABLE "MallDeliveryTask" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "assigneeId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "evidence" JSONB,
  "expectedVersion" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MallDeliveryTask_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "MallDeliveryTask_storeId_status_updatedAt_idx" ON "MallDeliveryTask"("storeId", "status", "updatedAt");
CREATE INDEX "MallDeliveryTask_assigneeId_status_updatedAt_idx" ON "MallDeliveryTask"("assigneeId", "status", "updatedAt");
ALTER TABLE "MallDeliveryTask" ADD CONSTRAINT "MallDeliveryTask_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SalesTransactionOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MallDeliveryTask" ADD CONSTRAINT "MallDeliveryTask_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
