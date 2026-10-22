CREATE TABLE "CooperationPartner" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "partnerNo" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "entityType" TEXT NOT NULL CHECK ("entityType" IN ('company', 'individual')),
  "entityName" TEXT NOT NULL,
  "contactName" TEXT NOT NULL,
  "contactPhone" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft','pending','active','rejected','paused','terminated')),
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
  "remark" TEXT NOT NULL DEFAULT '',
  "createdById" TEXT NOT NULL,
  "updatedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "CooperationPartner_status_createdAt_idx" ON "CooperationPartner"("status", "createdAt");
CREATE TABLE "CooperationPartnerStore" (
  "partnerId" TEXT NOT NULL REFERENCES "CooperationPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "storeId" TEXT NOT NULL REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  PRIMARY KEY ("partnerId", "storeId")
);
CREATE INDEX "CooperationPartnerStore_storeId_idx" ON "CooperationPartnerStore"("storeId");
CREATE TABLE "CooperationBusinessRule" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "businessType" TEXT NOT NULL CHECK ("businessType" IN ('temporary','managed','consignment')),
  "version" INTEGER NOT NULL CHECK ("version" > 0),
  "name" TEXT NOT NULL,
  "config" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft','approved')),
  "createdById" TEXT NOT NULL,
  "approvedById" TEXT,
  "approvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "CooperationBusinessRule_businessType_version_key" ON "CooperationBusinessRule"("businessType", "version");
CREATE INDEX "CooperationBusinessRule_businessType_status_createdAt_idx" ON "CooperationBusinessRule"("businessType", "status", "createdAt");
