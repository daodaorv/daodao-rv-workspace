-- CreateTable
CREATE TABLE "CommissionFeeRule" (
    "id" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "feeType" TEXT NOT NULL,
    "excludeFromCommission" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommissionFeeRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommissionFeeRule_resourceType_resourceId_status_idx" ON "CommissionFeeRule"("resourceType", "resourceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "CommissionFeeRule_resourceType_resourceId_feeType_key" ON "CommissionFeeRule"("resourceType", "resourceId", "feeType");
