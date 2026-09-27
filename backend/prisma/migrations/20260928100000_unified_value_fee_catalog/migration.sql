CREATE TABLE "ValueFee" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "businessLine" TEXT NOT NULL,
  "feeType" TEXT NOT NULL,
  "pricingUnit" TEXT NOT NULL,
  "priceCents" INTEGER NOT NULL,
  "scopeType" TEXT NOT NULL DEFAULT 'platform',
  "scope" JSONB NOT NULL DEFAULT '{}',
  "required" BOOLEAN NOT NULL DEFAULT false,
  "defaultSelected" BOOLEAN NOT NULL DEFAULT false,
  "sort" INTEGER NOT NULL DEFAULT 0,
  "maxDays" INTEGER,
  "sourceType" TEXT,
  "sourceId" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "status" TEXT NOT NULL DEFAULT 'active',
  "createdById" TEXT,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ValueFee_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ValueFee_code_key" ON "ValueFee"("code");
CREATE INDEX "ValueFee_businessLine_feeType_status_idx" ON "ValueFee"("businessLine", "feeType", "status");
CREATE INDEX "ValueFee_scopeType_status_idx" ON "ValueFee"("scopeType", "status");
CREATE INDEX "ValueFee_sourceType_sourceId_idx" ON "ValueFee"("sourceType", "sourceId");
