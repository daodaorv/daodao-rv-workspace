ALTER TABLE "Account"
  ADD COLUMN "memberPackageId" TEXT;

CREATE TABLE "MembershipBenefit" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "value" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MembershipBenefit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MembershipPackage" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "originalPrice" INTEGER NOT NULL,
    "durationMonths" INTEGER NOT NULL,
    "autoRenewEnabled" BOOLEAN NOT NULL DEFAULT true,
    "autoRenewDescription" TEXT NOT NULL DEFAULT '',
    "isRecommended" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MembershipPackage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MembershipPackageBenefit" (
    "packageId" TEXT NOT NULL,
    "benefitId" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MembershipPackageBenefit_pkey" PRIMARY KEY ("packageId", "benefitId")
);

CREATE INDEX "MembershipBenefit_active_sort_idx" ON "MembershipBenefit"("active", "sort");
CREATE INDEX "MembershipPackage_active_isRecommended_sort_idx" ON "MembershipPackage"("active", "isRecommended", "sort");
CREATE INDEX "MembershipPackageBenefit_benefitId_idx" ON "MembershipPackageBenefit"("benefitId");
CREATE INDEX "MembershipPackageBenefit_packageId_sort_idx" ON "MembershipPackageBenefit"("packageId", "sort");
CREATE INDEX "Account_memberPackageId_idx" ON "Account"("memberPackageId");

ALTER TABLE "Account" ADD CONSTRAINT "Account_memberPackageId_fkey" FOREIGN KEY ("memberPackageId") REFERENCES "MembershipPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MembershipPackageBenefit" ADD CONSTRAINT "MembershipPackageBenefit_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "MembershipPackage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipPackageBenefit" ADD CONSTRAINT "MembershipPackageBenefit_benefitId_fkey" FOREIGN KEY ("benefitId") REFERENCES "MembershipBenefit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
