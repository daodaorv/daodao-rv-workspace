-- Link aftersale incident reports to typed fulfillment work orders and vehicle operation cost records.
ALTER TABLE "OrderIncidentReport" ADD COLUMN "followUpTaskId" TEXT;
ALTER TABLE "OrderIncidentReport" ADD COLUMN "operationRecordId" TEXT;

CREATE UNIQUE INDEX "OrderIncidentReport_followUpTaskId_key" ON "OrderIncidentReport"("followUpTaskId");
CREATE UNIQUE INDEX "OrderIncidentReport_operationRecordId_key" ON "OrderIncidentReport"("operationRecordId");

ALTER TABLE "OrderIncidentReport"
  ADD CONSTRAINT "OrderIncidentReport_followUpTaskId_fkey"
  FOREIGN KEY ("followUpTaskId") REFERENCES "FulfillmentTask"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "OrderIncidentReport"
  ADD CONSTRAINT "OrderIncidentReport_operationRecordId_fkey"
  FOREIGN KEY ("operationRecordId") REFERENCES "VehicleOperationRecord"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
