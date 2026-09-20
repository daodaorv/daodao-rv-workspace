-- DropForeignKey
ALTER TABLE "CooperationBill" DROP CONSTRAINT "CooperationBill_storeId_fkey";

-- CreateTable
CREATE TABLE "CommissionPlan" (
    "id" TEXT NOT NULL,
    "planNo" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "businessType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "effectiveFrom" TIMESTAMP(3),
    "effectiveTo" TIMESTAMP(3),
    "basisType" TEXT NOT NULL,
    "participants" JSONB NOT NULL,
    "applicableFeeTypes" JSONB NOT NULL DEFAULT '[]',
    "excludedFeeTypes" JSONB NOT NULL DEFAULT '[]',
    "sourceShareOutsideOperation" BOOLEAN NOT NULL DEFAULT false,
    "settlementTrigger" TEXT NOT NULL,
    "settlementCycle" TEXT NOT NULL,
    "refundAdjustmentRule" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommissionPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommissionAllocation" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderNo" TEXT,
    "planId" TEXT NOT NULL,
    "planVersion" INTEGER NOT NULL,
    "partyId" TEXT NOT NULL,
    "partyRole" TEXT NOT NULL,
    "basisCents" INTEGER NOT NULL,
    "basisPoints" INTEGER NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "adjustmentCents" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'estimated',
    "feeSnapshot" JSONB NOT NULL,
    "planSnapshot" JSONB NOT NULL,
    "attributionSnapshot" JSONB,
    "settledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommissionAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommissionAdjustment" (
    "id" TEXT NOT NULL,
    "allocationId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "sourceReference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "submittedById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommissionAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierSettlement" (
    "id" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "subjectType" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "sourceNo" TEXT,
    "quotedCents" INTEGER,
    "approvedCents" INTEGER NOT NULL,
    "paidCents" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "privateCostSnapshot" JSONB NOT NULL,
    "proofAssetIds" JSONB NOT NULL DEFAULT '[]',
    "createdById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceWorkOrder" (
    "id" TEXT NOT NULL,
    "workOrderNo" TEXT NOT NULL,
    "serviceType" TEXT NOT NULL,
    "vehicleId" TEXT,
    "storeId" TEXT,
    "sourceId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'published',
    "publishedAmountCents" INTEGER NOT NULL,
    "executorAmountCents" INTEGER NOT NULL,
    "platformFeeCents" INTEGER NOT NULL DEFAULT 0,
    "materialAmountCents" INTEGER NOT NULL DEFAULT 0,
    "assigneeId" TEXT,
    "acceptedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "acceptedById" TEXT,
    "evidence" JSONB NOT NULL DEFAULT '[]',
    "requirementSnapshot" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceWorkOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommissionPlan_businessType_status_effectiveFrom_idx" ON "CommissionPlan"("businessType", "status", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "CommissionPlan_planNo_version_key" ON "CommissionPlan"("planNo", "version");

-- CreateIndex
CREATE INDEX "CommissionAllocation_partyId_status_createdAt_idx" ON "CommissionAllocation"("partyId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "CommissionAllocation_orderId_createdAt_idx" ON "CommissionAllocation"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "CommissionAllocation_planId_planVersion_idx" ON "CommissionAllocation"("planId", "planVersion");

-- CreateIndex
CREATE UNIQUE INDEX "CommissionAllocation_orderId_partyId_partyRole_key" ON "CommissionAllocation"("orderId", "partyId", "partyRole");

-- CreateIndex
CREATE INDEX "CommissionAdjustment_allocationId_status_idx" ON "CommissionAdjustment"("allocationId", "status");

-- CreateIndex
CREATE INDEX "CommissionAdjustment_orderId_createdAt_idx" ON "CommissionAdjustment"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "SupplierSettlement_subjectId_status_createdAt_idx" ON "SupplierSettlement"("subjectId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "SupplierSettlement_sourceType_sourceId_idx" ON "SupplierSettlement"("sourceType", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierSettlement_subjectId_sourceType_sourceId_key" ON "SupplierSettlement"("subjectId", "sourceType", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceWorkOrder_workOrderNo_key" ON "ServiceWorkOrder"("workOrderNo");

-- CreateIndex
CREATE INDEX "ServiceWorkOrder_serviceType_status_createdAt_idx" ON "ServiceWorkOrder"("serviceType", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ServiceWorkOrder_assigneeId_status_createdAt_idx" ON "ServiceWorkOrder"("assigneeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ServiceWorkOrder_vehicleId_createdAt_idx" ON "ServiceWorkOrder"("vehicleId", "createdAt");
