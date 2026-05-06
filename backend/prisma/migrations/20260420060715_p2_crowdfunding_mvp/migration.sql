-- CreateTable
CREATE TABLE "CrowdfundingModel" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "thumbnail" TEXT NOT NULL,
    "images" JSONB NOT NULL,
    "purchasePrice" INTEGER NOT NULL,
    "suggestedShares" INTEGER NOT NULL,
    "suggestedPricePerShare" INTEGER NOT NULL,
    "estimatedMonthlyIncome" INTEGER NOT NULL,
    "estimatedAnnualReturn" DOUBLE PRECISION NOT NULL,
    "description" TEXT NOT NULL,
    "specifications" JSONB NOT NULL,
    "isRecommended" BOOLEAN NOT NULL DEFAULT false,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrowdfundingModel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrowdfundingProject" (
    "id" TEXT NOT NULL,
    "projectNo" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "initiatorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "images" JSONB NOT NULL,
    "totalShares" INTEGER NOT NULL,
    "pricePerShare" INTEGER NOT NULL,
    "targetAmount" INTEGER NOT NULL,
    "soldShares" INTEGER NOT NULL DEFAULT 0,
    "participantCount" INTEGER NOT NULL DEFAULT 0,
    "estimatedMonthlyIncome" INTEGER NOT NULL,
    "estimatedAnnualReturn" DOUBLE PRECISION NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewRemark" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "startTime" TIMESTAMP(3),
    "endTime" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrowdfundingProject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrowdfundingSubscription" (
    "id" TEXT NOT NULL,
    "subscriptionNo" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "shareCount" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "remark" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrowdfundingSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CrowdfundingProject_projectNo_key" ON "CrowdfundingProject"("projectNo");

-- CreateIndex
CREATE INDEX "CrowdfundingProject_modelId_createdAt_idx" ON "CrowdfundingProject"("modelId", "createdAt");

-- CreateIndex
CREATE INDEX "CrowdfundingProject_initiatorId_createdAt_idx" ON "CrowdfundingProject"("initiatorId", "createdAt");

-- CreateIndex
CREATE INDEX "CrowdfundingProject_status_createdAt_idx" ON "CrowdfundingProject"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrowdfundingSubscription_subscriptionNo_key" ON "CrowdfundingSubscription"("subscriptionNo");

-- CreateIndex
CREATE INDEX "CrowdfundingSubscription_accountId_createdAt_idx" ON "CrowdfundingSubscription"("accountId", "createdAt");

-- CreateIndex
CREATE INDEX "CrowdfundingSubscription_projectId_createdAt_idx" ON "CrowdfundingSubscription"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "CrowdfundingSubscription_projectId_accountId_idx" ON "CrowdfundingSubscription"("projectId", "accountId");

-- AddForeignKey
ALTER TABLE "CrowdfundingProject" ADD CONSTRAINT "CrowdfundingProject_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "CrowdfundingModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingProject" ADD CONSTRAINT "CrowdfundingProject_initiatorId_fkey" FOREIGN KEY ("initiatorId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingProject" ADD CONSTRAINT "CrowdfundingProject_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingSubscription" ADD CONSTRAINT "CrowdfundingSubscription_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "CrowdfundingProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingSubscription" ADD CONSTRAINT "CrowdfundingSubscription_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
