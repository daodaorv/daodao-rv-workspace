CREATE TABLE "ServiceCatalogItem" (
  "id" TEXT NOT NULL,
  "serviceCode" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'fulfillment',
  "businessLines" JSONB NOT NULL DEFAULT '[]',
  "requiresExecutor" BOOLEAN NOT NULL DEFAULT true,
  "customerVisible" BOOLEAN NOT NULL DEFAULT false,
  "status" TEXT NOT NULL DEFAULT 'active',
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ServiceCatalogItem_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ServiceCatalogItem_serviceCode_key" ON "ServiceCatalogItem"("serviceCode");
CREATE INDEX "ServiceCatalogItem_category_status_idx" ON "ServiceCatalogItem"("category", "status");
CREATE INDEX "ServiceCatalogItem_customerVisible_status_idx" ON "ServiceCatalogItem"("customerVisible", "status");

CREATE TABLE "CooperationPartnerServiceCapability" (
  "id" TEXT NOT NULL,
  "partnerId" TEXT NOT NULL,
  "serviceCatalogItemId" TEXT NOT NULL,
  "storeScopeMode" TEXT NOT NULL DEFAULT 'selected_stores',
  "configSnapshot" JSONB NOT NULL DEFAULT '{}',
  "status" TEXT NOT NULL DEFAULT 'active',
  "validFrom" TIMESTAMP(3),
  "validTo" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CooperationPartnerServiceCapability_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CooperationPartnerServiceCapability_partnerId_serviceCatalogItemId_key" ON "CooperationPartnerServiceCapability"("partnerId", "serviceCatalogItemId");
CREATE INDEX "CooperationPartnerServiceCapability_serviceCatalogItemId_status_idx" ON "CooperationPartnerServiceCapability"("serviceCatalogItemId", "status");
CREATE INDEX "CooperationPartnerServiceCapability_partnerId_status_idx" ON "CooperationPartnerServiceCapability"("partnerId", "status");

ALTER TABLE "CooperationServiceOrder" ADD COLUMN "serviceCode" TEXT;
ALTER TABLE "CooperationServiceOrder" ADD COLUMN "serviceCatalogVersion" INTEGER;
ALTER TABLE "CooperationServiceOrder" ADD COLUMN "workOrderId" TEXT;
CREATE INDEX "CooperationServiceOrder_serviceCode_status_createdAt_idx" ON "CooperationServiceOrder"("serviceCode", "status", "createdAt");

ALTER TABLE "ServiceWorkOrder" ADD COLUMN "serviceCode" TEXT;
ALTER TABLE "ServiceWorkOrder" ADD COLUMN "sourceType" TEXT DEFAULT 'manual';
ALTER TABLE "ServiceWorkOrder" ADD COLUMN "sourceNo" TEXT;
ALTER TABLE "ServiceWorkOrder" ADD COLUMN "serviceCatalogVersion" INTEGER;
CREATE INDEX "ServiceWorkOrder_sourceType_sourceId_idx" ON "ServiceWorkOrder"("sourceType", "sourceId");
UPDATE "ServiceWorkOrder" SET "serviceCode" = "serviceType" WHERE "serviceCode" IS NULL;
CREATE INDEX "ServiceWorkOrder_serviceCode_status_createdAt_idx" ON "ServiceWorkOrder"("serviceCode", "status", "createdAt");

ALTER TABLE "ServiceExecutorDirectoryType" ADD COLUMN "serviceCatalogItemId" TEXT;
CREATE INDEX "ServiceExecutorDirectoryType_serviceCatalogItemId_idx" ON "ServiceExecutorDirectoryType"("serviceCatalogItemId");

INSERT INTO "ServiceCatalogItem" ("id", "serviceCode", "name", "category", "businessLines", "requiresExecutor", "customerVisible", "updatedAt") VALUES
  ('svc_cleaning', 'cleaning', '整备清洁', 'fulfillment', '["rental","cooperation","aftersale"]', true, false, CURRENT_TIMESTAMP),
  ('svc_repair', 'repair', '维修', 'fulfillment', '["rental","cooperation","aftersale"]', true, false, CURRENT_TIMESTAMP),
  ('svc_maintenance', 'maintenance', '维护', 'fulfillment', '["rental","cooperation","aftersale"]', true, false, CURRENT_TIMESTAMP),
  ('svc_inspection', 'inspection', '检查', 'fulfillment', '["rental","cooperation","aftersale"]', true, false, CURRENT_TIMESTAMP),
  ('svc_parking', 'parking', '停车', 'cooperation', '["cooperation"]', true, true, CURRENT_TIMESTAMP),
  ('svc_handover', 'handover', '取还车一组', 'cooperation', '["cooperation"]', true, true, CURRENT_TIMESTAMP),
  ('svc_rescue', 'rescue', '道路救援', 'aftersale', '["rental","aftersale"]', true, false, CURRENT_TIMESTAMP),
  ('svc_incident_followup', 'incident_followup', '异常跟进', 'aftersale', '["rental","aftersale"]', true, false, CURRENT_TIMESTAMP)
ON CONFLICT ("serviceCode") DO NOTHING;

UPDATE "ServiceExecutorDirectoryType" t
SET "serviceCatalogItemId" = c."id"
FROM "ServiceCatalogItem" c
WHERE c."serviceCode" = t."serviceType";

ALTER TABLE "CooperationPartnerServiceCapability" ADD CONSTRAINT "CooperationPartnerServiceCapability_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "CooperationPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CooperationPartnerServiceCapability" ADD CONSTRAINT "CooperationPartnerServiceCapability_serviceCatalogItemId_fkey" FOREIGN KEY ("serviceCatalogItemId") REFERENCES "ServiceCatalogItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ServiceExecutorDirectoryType" ADD CONSTRAINT "ServiceExecutorDirectoryType_serviceCatalogItemId_fkey" FOREIGN KEY ("serviceCatalogItemId") REFERENCES "ServiceCatalogItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

