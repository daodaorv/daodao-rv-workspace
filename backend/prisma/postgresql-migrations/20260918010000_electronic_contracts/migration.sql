CREATE TABLE "ElectronicContract" (
 "id" TEXT PRIMARY KEY, "businessType" TEXT NOT NULL, "businessId" TEXT NOT NULL,
 "accountId" TEXT NOT NULL REFERENCES "Account"("id") ON DELETE RESTRICT,
 "storeId" TEXT NOT NULL REFERENCES "Store"("id") ON DELETE RESTRICT,
 "templateId" TEXT NOT NULL, "version" INTEGER NOT NULL, "title" TEXT NOT NULL,
 "html" TEXT NOT NULL, "contentHash" TEXT NOT NULL, "signers" JSONB NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'draft', "environment" TEXT NOT NULL DEFAULT 'sandbox',
 "applyNo" TEXT, "errorCode" TEXT, "archiveStatus" TEXT NOT NULL DEFAULT 'pending',
 "archivePath" TEXT, "archiveHash" TEXT, "evidencePath" TEXT, "evidenceHash" TEXT,
 "leaseUntil" TIMESTAMP(3), "createdBy" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "ElectronicContract_business_version_key" ON "ElectronicContract"("businessType","businessId","templateId","version");
CREATE UNIQUE INDEX "ElectronicContract_applyNo_key" ON "ElectronicContract"("applyNo");
CREATE INDEX "ElectronicContract_accountId_createdAt_idx" ON "ElectronicContract"("accountId","createdAt");
CREATE INDEX "ElectronicContract_status_updatedAt_idx" ON "ElectronicContract"("status","updatedAt");
CREATE TABLE "ElectronicContractEvent" (
 "id" TEXT PRIMARY KEY, "contractId" TEXT NOT NULL REFERENCES "ElectronicContract"("id") ON DELETE RESTRICT,
 "eventKey" TEXT NOT NULL UNIQUE, "kind" TEXT NOT NULL, "processed" BOOLEAN NOT NULL DEFAULT false,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ElectronicContractEvent_processed_createdAt_idx" ON "ElectronicContractEvent"("processed","createdAt");
