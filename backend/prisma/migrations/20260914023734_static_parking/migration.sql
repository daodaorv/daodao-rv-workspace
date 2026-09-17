-- DropIndex
DROP INDEX "Account_memberPackageId_idx";

-- DropIndex
DROP INDEX "HostingVehicleBinding_contractStatus_createdAt_idx";

-- DropIndex
DROP INDEX "InviteRewardRule_active_startsAt_endsAt_idx";

-- DropIndex
DROP INDEX "InviteRewardRule_audienceType_active_idx";

-- DropIndex
DROP INDEX "MembershipBenefit_active_sort_idx";

-- DropIndex
DROP INDEX "MembershipPackage_active_isRecommended_sort_idx";

-- CreateTable
CREATE TABLE "StaticParkingPlan" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "monthlyFee" INTEGER NOT NULL,
    "benefits" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaticParkingPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaticParkingApplication" (
    "id" TEXT NOT NULL,
    "applicationNo" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "months" INTEGER NOT NULL,
    "totalFee" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
    "paymentStatus" TEXT NOT NULL DEFAULT 'UNPAID',
    "contractNo" TEXT,
    "startAt" TIMESTAMP(3),
    "endAt" TIMESTAMP(3),
    "nextRenewalAt" TIMESTAMP(3),
    "reminderSentAt" TIMESTAMP(3),
    "refundStatus" TEXT NOT NULL DEFAULT 'NONE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaticParkingApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaticParkingPayment" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "transactionNo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaticParkingPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaticParkingReview" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "remark" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaticParkingReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaticParkingRenewal" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "months" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaticParkingRenewal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaticParkingRefund" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaticParkingRefund_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StaticParkingPlan_code_key" ON "StaticParkingPlan"("code");

-- CreateIndex
CREATE UNIQUE INDEX "StaticParkingApplication_applicationNo_key" ON "StaticParkingApplication"("applicationNo");

-- CreateIndex
CREATE INDEX "StaticParkingApplication_accountId_status_idx" ON "StaticParkingApplication"("accountId", "status");

-- AddForeignKey
ALTER TABLE "StaticParkingApplication" ADD CONSTRAINT "StaticParkingApplication_planId_fkey" FOREIGN KEY ("planId") REFERENCES "StaticParkingPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaticParkingPayment" ADD CONSTRAINT "StaticParkingPayment_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "StaticParkingApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaticParkingReview" ADD CONSTRAINT "StaticParkingReview_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "StaticParkingApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaticParkingRenewal" ADD CONSTRAINT "StaticParkingRenewal_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "StaticParkingApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaticParkingRefund" ADD CONSTRAINT "StaticParkingRefund_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "StaticParkingApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "CrowdfundingSelfUseBooking_accountId_projectId_status_startDate" RENAME TO "CrowdfundingSelfUseBooking_accountId_projectId_status_start_idx";

-- RenameIndex
ALTER INDEX "CrowdfundingSubscription_riskDisclosureVersion_riskConfirmedAt_" RENAME TO "CrowdfundingSubscription_riskDisclosureVersion_riskConfirme_idx";

-- RenameIndex
ALTER INDEX "OrderIncidentResolutionLedger_responsibility_status_createdAt_i" RENAME TO "OrderIncidentResolutionLedger_responsibility_status_created_idx";

-- RenameIndex
ALTER INDEX "OrderIncidentVendorSettlementLedger_accountId_status_createdAt_" RENAME TO "OrderIncidentVendorSettlementLedger_accountId_status_create_idx";

-- RenameIndex
ALTER INDEX "OrderIncidentVendorSettlementLedger_expenseType_status_createdA" RENAME TO "OrderIncidentVendorSettlementLedger_expenseType_status_crea_idx";

-- RenameIndex
ALTER INDEX "OrderIncidentVendorSettlementLedger_operationRecordId_createdAt" RENAME TO "OrderIncidentVendorSettlementLedger_operationRecordId_creat_idx";

-- RenameIndex
ALTER INDEX "OrderIncidentVendorSettlementLedger_vendorName_status_createdAt" RENAME TO "OrderIncidentVendorSettlementLedger_vendorName_status_creat_idx";

-- RenameIndex
ALTER INDEX "StaffAccountApplication_targetUserType_roleCode_status_createdA" RENAME TO "StaffAccountApplication_targetUserType_roleCode_status_crea_idx";
