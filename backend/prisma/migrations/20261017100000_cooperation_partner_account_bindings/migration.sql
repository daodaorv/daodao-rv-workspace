BEGIN;
CREATE TABLE "CooperationPartnerAccountBinding" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "partnerId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'active' CHECK ("status" IN ('active', 'inactive')),
  "createdById" TEXT NOT NULL,
  "updatedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CooperationPartnerAccountBinding_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CooperationPartnerAccountBinding_accountId_key" ON "CooperationPartnerAccountBinding"("accountId");
CREATE INDEX "CooperationPartnerAccountBinding_partnerId_status_idx" ON "CooperationPartnerAccountBinding"("partnerId", "status");
ALTER TABLE "CooperationPartnerAccountBinding" ADD CONSTRAINT "CooperationPartnerAccountBinding_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CooperationPartnerAccountBinding" ADD CONSTRAINT "CooperationPartnerAccountBinding_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "CooperationPartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;
INSERT INTO "CooperationPartnerAccountBinding" ("id", "accountId", "partnerId", "status", "createdById", "updatedById", "createdAt", "updatedAt")
SELECT 'migrated-' || "id", "accountId", "id", 'active', "createdById", "updatedById", "createdAt", "updatedAt"
FROM "CooperationPartner" WHERE "accountId" IS NOT NULL;
ALTER TABLE "CooperationPartner" DROP CONSTRAINT "CooperationPartner_accountId_fkey";
DROP INDEX "CooperationPartner_accountId_key";
ALTER TABLE "CooperationPartner" DROP COLUMN "accountId";
COMMIT;
