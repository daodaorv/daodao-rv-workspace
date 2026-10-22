-- Existing reservations remain unclassified: do not infer vehicle identity from a plate.
ALTER TABLE "CooperationServiceOrder"
  ADD COLUMN "orderType" TEXT,
  ADD COLUMN "orderId" TEXT,
  ADD COLUMN "vehicleId" TEXT,
  ADD COLUMN "settlementDirection" TEXT;
ALTER TABLE "CooperationServiceOrder" ADD CONSTRAINT "CooperationServiceOrder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CooperationServiceOrder" ADD CONSTRAINT "CooperationServiceOrder_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "CooperationServiceOrder_orderType_orderId_idx" ON "CooperationServiceOrder"("orderType", "orderId");
ALTER TABLE "CooperationServiceOrder" ADD CONSTRAINT "CooperationServiceOrder_origin_check" CHECK (
  ("orderType" IS NULL AND "orderId" IS NULL AND "settlementDirection" IS NULL)
  OR ("orderType" IS NOT NULL AND "vehicleId" IS NOT NULL AND (
    ("orderType" = 'platform' AND "orderId" IS NOT NULL AND "externalOrderNo" IS NULL AND "settlementDirection" = 'payable')
    OR ("orderType" = 'external' AND "orderId" IS NULL AND LENGTH(TRIM("externalOrderNo")) > 0 AND "settlementDirection" = 'receivable')
  ))
);
ALTER TABLE "CooperationProcurementOrder" ADD COLUMN "workOrderId" TEXT;
CREATE UNIQUE INDEX "CooperationProcurementOrder_workOrderId_key" ON "CooperationProcurementOrder"("workOrderId");
ALTER TABLE "CooperationProcurementOrder" ADD CONSTRAINT "CooperationProcurementOrder_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "ServiceWorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
