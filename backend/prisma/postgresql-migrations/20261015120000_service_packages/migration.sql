CREATE TABLE "ServicePackage" (
    "id" TEXT NOT NULL,
    "packageNo" TEXT NOT NULL,
    "serviceCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "storeScopeMode" TEXT NOT NULL DEFAULT 'all_stores',
    "storeIds" JSONB NOT NULL DEFAULT '[]',
    "fixedAmountCents" INTEGER NOT NULL,
    "items" JSONB NOT NULL,
    "standardMinutes" INTEGER,
    "evidenceRules" JSONB NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ServicePackage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ServicePackage_packageNo_key" ON "ServicePackage"("packageNo");
CREATE INDEX "ServicePackage_serviceCode_status_version_idx" ON "ServicePackage"("serviceCode", "status", "version");
CREATE INDEX "ServicePackage_status_createdAt_idx" ON "ServicePackage"("status", "createdAt");
