CREATE TABLE "ConsignmentSettlementRevision" (
  "id" TEXT NOT NULL,
  "mandateId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "status" TEXT NOT NULL,
  "snapshot" JSONB NOT NULL,
  "createdById" TEXT NOT NULL,
  "reviewedById" TEXT,
  "paidRecordedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConsignmentSettlementRevision_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ConsignmentSettlementRevision_mandateId_version_key" ON "ConsignmentSettlementRevision"("mandateId", "version");
CREATE INDEX "ConsignmentSettlementRevision_mandateId_createdAt_idx" ON "ConsignmentSettlementRevision"("mandateId", "createdAt");
ALTER TABLE "ConsignmentSettlementRevision" ADD CONSTRAINT "ConsignmentSettlementRevision_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "ConsignmentMandate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
