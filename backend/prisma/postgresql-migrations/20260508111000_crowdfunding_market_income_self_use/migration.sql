-- CreateTable
CREATE TABLE "CrowdfundingShareListing" (
    "id" TEXT NOT NULL,
    "listingNo" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "buyerId" TEXT,
    "shares" INTEGER NOT NULL,
    "pricePerShare" INTEGER NOT NULL,
    "referencePrice" INTEGER NOT NULL,
    "totalAmount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'listing',
    "paymentMethod" TEXT,
    "listedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrowdfundingShareListing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrowdfundingIncomeRecord" (
    "id" TEXT NOT NULL,
    "incomeNo" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "listingId" TEXT,
    "amount" INTEGER NOT NULL,
    "withdrawnAmount" INTEGER NOT NULL DEFAULT 0,
    "pendingWithdrawalAmount" INTEGER NOT NULL DEFAULT 0,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'available',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrowdfundingIncomeRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrowdfundingIncomeWithdrawal" (
    "id" TEXT NOT NULL,
    "withdrawalNo" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "accountInfo" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrowdfundingIncomeWithdrawal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrowdfundingSelfUseBooking" (
    "id" TEXT NOT NULL,
    "bookingNo" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "shareId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "days" INTEGER NOT NULL,
    "purpose" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrowdfundingSelfUseBooking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CrowdfundingShareListing_listingNo_key" ON "CrowdfundingShareListing"("listingNo");

-- CreateIndex
CREATE INDEX "CrowdfundingShareListing_subscriptionId_status_createdAt_idx" ON "CrowdfundingShareListing"("subscriptionId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "CrowdfundingShareListing_projectId_status_createdAt_idx" ON "CrowdfundingShareListing"("projectId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "CrowdfundingShareListing_sellerId_status_createdAt_idx" ON "CrowdfundingShareListing"("sellerId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "CrowdfundingShareListing_buyerId_status_createdAt_idx" ON "CrowdfundingShareListing"("buyerId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrowdfundingIncomeRecord_incomeNo_key" ON "CrowdfundingIncomeRecord"("incomeNo");

-- CreateIndex
CREATE INDEX "CrowdfundingIncomeRecord_accountId_status_createdAt_idx" ON "CrowdfundingIncomeRecord"("accountId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "CrowdfundingIncomeRecord_projectId_createdAt_idx" ON "CrowdfundingIncomeRecord"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "CrowdfundingIncomeRecord_listingId_createdAt_idx" ON "CrowdfundingIncomeRecord"("listingId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrowdfundingIncomeWithdrawal_withdrawalNo_key" ON "CrowdfundingIncomeWithdrawal"("withdrawalNo");

-- CreateIndex
CREATE INDEX "CrowdfundingIncomeWithdrawal_accountId_status_createdAt_idx" ON "CrowdfundingIncomeWithdrawal"("accountId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrowdfundingSelfUseBooking_bookingNo_key" ON "CrowdfundingSelfUseBooking"("bookingNo");

-- CreateIndex
CREATE INDEX "CrowdfundingSelfUseBooking_accountId_projectId_status_startDate_idx" ON "CrowdfundingSelfUseBooking"("accountId", "projectId", "status", "startDate");

-- CreateIndex
CREATE INDEX "CrowdfundingSelfUseBooking_shareId_status_startDate_idx" ON "CrowdfundingSelfUseBooking"("shareId", "status", "startDate");

-- CreateIndex
CREATE INDEX "CrowdfundingSelfUseBooking_storeId_status_startDate_idx" ON "CrowdfundingSelfUseBooking"("storeId", "status", "startDate");

-- AddForeignKey
ALTER TABLE "CrowdfundingShareListing" ADD CONSTRAINT "CrowdfundingShareListing_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "CrowdfundingSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingShareListing" ADD CONSTRAINT "CrowdfundingShareListing_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "CrowdfundingProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingShareListing" ADD CONSTRAINT "CrowdfundingShareListing_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingShareListing" ADD CONSTRAINT "CrowdfundingShareListing_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingIncomeRecord" ADD CONSTRAINT "CrowdfundingIncomeRecord_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingIncomeRecord" ADD CONSTRAINT "CrowdfundingIncomeRecord_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "CrowdfundingProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingIncomeRecord" ADD CONSTRAINT "CrowdfundingIncomeRecord_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "CrowdfundingShareListing"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingIncomeWithdrawal" ADD CONSTRAINT "CrowdfundingIncomeWithdrawal_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingSelfUseBooking" ADD CONSTRAINT "CrowdfundingSelfUseBooking_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingSelfUseBooking" ADD CONSTRAINT "CrowdfundingSelfUseBooking_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "CrowdfundingProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingSelfUseBooking" ADD CONSTRAINT "CrowdfundingSelfUseBooking_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "CrowdfundingSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrowdfundingSelfUseBooking" ADD CONSTRAINT "CrowdfundingSelfUseBooking_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
