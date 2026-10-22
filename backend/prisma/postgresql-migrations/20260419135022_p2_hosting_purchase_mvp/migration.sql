-- CreateTable
CREATE TABLE "HostingVehicleModel" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "image" TEXT NOT NULL,
    "images" JSONB NOT NULL,
    "price" INTEGER NOT NULL,
    "seats" INTEGER NOT NULL,
    "beds" INTEGER NOT NULL,
    "transmission" TEXT NOT NULL,
    "length" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "weight" INTEGER NOT NULL,
    "fuelType" TEXT NOT NULL,
    "displacement" TEXT NOT NULL,
    "minMonthlyIncome" INTEGER NOT NULL,
    "profitShare" INTEGER NOT NULL,
    "estimatedYearlyIncome" INTEGER NOT NULL,
    "subsidyPolicy" TEXT NOT NULL,
    "insurance" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "detailedFeatures" JSONB NOT NULL,
    "isPopular" BOOLEAN NOT NULL DEFAULT false,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HostingVehicleModel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HostingPurchaseApplication" (
    "id" TEXT NOT NULL,
    "applicationNo" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "city" TEXT,
    "purchaseMethod" TEXT,
    "budget" INTEGER,
    "remark" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewRemark" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HostingPurchaseApplication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HostingPurchaseApplication_applicationNo_key" ON "HostingPurchaseApplication"("applicationNo");

-- CreateIndex
CREATE INDEX "HostingPurchaseApplication_accountId_createdAt_idx" ON "HostingPurchaseApplication"("accountId", "createdAt");

-- CreateIndex
CREATE INDEX "HostingPurchaseApplication_modelId_createdAt_idx" ON "HostingPurchaseApplication"("modelId", "createdAt");

-- CreateIndex
CREATE INDEX "HostingPurchaseApplication_status_createdAt_idx" ON "HostingPurchaseApplication"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "HostingPurchaseApplication" ADD CONSTRAINT "HostingPurchaseApplication_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HostingPurchaseApplication" ADD CONSTRAINT "HostingPurchaseApplication_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "HostingVehicleModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HostingPurchaseApplication" ADD CONSTRAINT "HostingPurchaseApplication_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
