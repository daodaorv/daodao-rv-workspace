-- CreateTable
CREATE TABLE "CooperationPartnerRole" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "config" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CooperationPartnerRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CooperationSettlementAccount" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "accountType" TEXT NOT NULL,
    "accountName" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "bankName" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CooperationSettlementAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CooperationResourceBinding" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "relationRole" TEXT NOT NULL,
    "basisPoints" INTEGER,
    "config" JSONB NOT NULL DEFAULT '{}',
    "effectiveFrom" TIMESTAMP(3),
    "effectiveTo" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CooperationResourceBinding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommissionPlanScope" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT,
    "role" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommissionPlanScope_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CooperationPartnerRole_role_status_idx" ON "CooperationPartnerRole"("role", "status");

-- CreateIndex
CREATE UNIQUE INDEX "CooperationPartnerRole_partnerId_role_key" ON "CooperationPartnerRole"("partnerId", "role");

-- CreateIndex
CREATE INDEX "CooperationSettlementAccount_partnerId_status_idx" ON "CooperationSettlementAccount"("partnerId", "status");

-- CreateIndex
CREATE INDEX "CooperationResourceBinding_resourceType_resourceId_status_idx" ON "CooperationResourceBinding"("resourceType", "resourceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "CooperationResourceBinding_partnerId_resourceType_resourceI_key" ON "CooperationResourceBinding"("partnerId", "resourceType", "resourceId", "relationRole");

-- CreateIndex
CREATE INDEX "CommissionPlanScope_resourceType_resourceId_idx" ON "CommissionPlanScope"("resourceType", "resourceId");

-- CreateIndex
CREATE INDEX "CommissionPlanScope_planId_idx" ON "CommissionPlanScope"("planId");

-- AddForeignKey
ALTER TABLE "CooperationPartnerRole" ADD CONSTRAINT "CooperationPartnerRole_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "CooperationPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CooperationSettlementAccount" ADD CONSTRAINT "CooperationSettlementAccount_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "CooperationPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CooperationResourceBinding" ADD CONSTRAINT "CooperationResourceBinding_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "CooperationPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionPlanScope" ADD CONSTRAINT "CommissionPlanScope_planId_fkey" FOREIGN KEY ("planId") REFERENCES "CommissionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
