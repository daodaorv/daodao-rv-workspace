ALTER TABLE "MembershipBenefit"
  ADD COLUMN "grantQuantity" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "validityDays" INTEGER;

CREATE TABLE "MembershipEntitlement" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "benefitId" TEXT NOT NULL,
  "packageId" TEXT,
  "sourceType" TEXT NOT NULL,
  "sourceId" TEXT,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'active',
  "totalQuantity" INTEGER NOT NULL DEFAULT 1,
  "remainingQuantity" INTEGER NOT NULL DEFAULT 0,
  "usedQuantity" INTEGER NOT NULL DEFAULT 0,
  "validFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3),
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MembershipEntitlement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MembershipEntitlementEvent" (
  "id" TEXT NOT NULL,
  "entitlementId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "quantity" INTEGER,
  "beforeRemaining" INTEGER,
  "afterRemaining" INTEGER,
  "reason" TEXT NOT NULL,
  "operatorId" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MembershipEntitlementEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MembershipEntitlement_accountId_status_expiresAt_idx" ON "MembershipEntitlement"("accountId", "status", "expiresAt");
CREATE INDEX "MembershipEntitlement_benefitId_status_idx" ON "MembershipEntitlement"("benefitId", "status");
CREATE INDEX "MembershipEntitlement_packageId_issuedAt_idx" ON "MembershipEntitlement"("packageId", "issuedAt");
CREATE INDEX "MembershipEntitlement_sourceType_sourceId_idx" ON "MembershipEntitlement"("sourceType", "sourceId");
CREATE INDEX "MembershipEntitlementEvent_entitlementId_createdAt_idx" ON "MembershipEntitlementEvent"("entitlementId", "createdAt");
CREATE INDEX "MembershipEntitlementEvent_action_createdAt_idx" ON "MembershipEntitlementEvent"("action", "createdAt");
CREATE INDEX "MembershipEntitlementEvent_operatorId_createdAt_idx" ON "MembershipEntitlementEvent"("operatorId", "createdAt");

ALTER TABLE "MembershipEntitlement" ADD CONSTRAINT "MembershipEntitlement_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipEntitlement" ADD CONSTRAINT "MembershipEntitlement_benefitId_fkey" FOREIGN KEY ("benefitId") REFERENCES "MembershipBenefit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MembershipEntitlement" ADD CONSTRAINT "MembershipEntitlement_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "MembershipPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MembershipEntitlementEvent" ADD CONSTRAINT "MembershipEntitlementEvent_entitlementId_fkey" FOREIGN KEY ("entitlementId") REFERENCES "MembershipEntitlement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipEntitlementEvent" ADD CONSTRAINT "MembershipEntitlementEvent_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;