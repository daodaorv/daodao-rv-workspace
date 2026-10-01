ALTER TABLE "FulfillmentTask" ADD COLUMN "serviceWorkOrderId" TEXT;
CREATE INDEX "FulfillmentTask_serviceWorkOrderId_taskType_idx" ON "FulfillmentTask"("serviceWorkOrderId", "taskType");
ALTER TABLE "FulfillmentTask" ADD CONSTRAINT "FulfillmentTask_serviceWorkOrderId_fkey" FOREIGN KEY ("serviceWorkOrderId") REFERENCES "ServiceWorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CooperationServiceOrder" ADD CONSTRAINT "CooperationServiceOrder_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "ServiceWorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "ServiceWorkOrder_sourceType_sourceId_key" ON "ServiceWorkOrder"("sourceType", "sourceId");
