ALTER TABLE "ServiceWorkOrder" ADD COLUMN IF NOT EXISTS "incidentReportId" TEXT;
ALTER TABLE "ServiceWorkOrder" ADD COLUMN IF NOT EXISTS "executorSnapshot" JSONB;
ALTER TABLE "ServiceWorkOrder" ADD COLUMN IF NOT EXISTS "acceptanceSnapshot" JSONB;
CREATE INDEX IF NOT EXISTS "ServiceWorkOrder_incidentReportId_createdAt_idx" ON "ServiceWorkOrder"("incidentReportId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "ServiceWorkOrder_sourceType_sourceId_key" ON "ServiceWorkOrder"("sourceType", "sourceId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ServiceWorkOrder_incidentReportId_fkey') THEN
    ALTER TABLE "ServiceWorkOrder" ADD CONSTRAINT "ServiceWorkOrder_incidentReportId_fkey" FOREIGN KEY ("incidentReportId") REFERENCES "OrderIncidentReport"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
