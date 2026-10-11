ALTER TABLE "ElectronicContract"
  ADD COLUMN "archiveAssetId" TEXT,
  ADD COLUMN "evidenceAssetId" TEXT;

ALTER TABLE "ElectronicContract"
  DROP COLUMN "archivePath",
  DROP COLUMN "evidencePath";

CREATE INDEX "ElectronicContract_archiveAssetId_idx" ON "ElectronicContract"("archiveAssetId");
CREATE INDEX "ElectronicContract_evidenceAssetId_idx" ON "ElectronicContract"("evidenceAssetId");
