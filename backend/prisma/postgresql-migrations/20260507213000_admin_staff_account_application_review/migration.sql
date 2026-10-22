CREATE TABLE "StaffAccountApplication" (
  "id" TEXT NOT NULL,
  "applicationNo" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "targetUserType" TEXT NOT NULL,
  "roleCode" TEXT NOT NULL,
  "applicantName" TEXT NOT NULL,
  "applicantPhone" TEXT NOT NULL,
  "storeId" TEXT,
  "identityDocumentNo" TEXT,
  "identityDocumentFront" TEXT,
  "identityDocumentBack" TEXT,
  "businessLicenseImage" TEXT,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "reviewRemark" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "StaffAccountApplication_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StaffAccountApplication_applicationNo_key"
  ON "StaffAccountApplication"("applicationNo");

CREATE INDEX "StaffAccountApplication_accountId_createdAt_idx"
  ON "StaffAccountApplication"("accountId", "createdAt");

CREATE INDEX "StaffAccountApplication_status_createdAt_idx"
  ON "StaffAccountApplication"("status", "createdAt");

CREATE INDEX "StaffAccountApplication_targetUserType_roleCode_status_createdAt_idx"
  ON "StaffAccountApplication"("targetUserType", "roleCode", "status", "createdAt");

CREATE INDEX "StaffAccountApplication_applicantPhone_createdAt_idx"
  ON "StaffAccountApplication"("applicantPhone", "createdAt");

ALTER TABLE "StaffAccountApplication"
  ADD CONSTRAINT "StaffAccountApplication_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StaffAccountApplication"
  ADD CONSTRAINT "StaffAccountApplication_reviewedById_fkey"
  FOREIGN KEY ("reviewedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
