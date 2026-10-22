ALTER TABLE "VehicleAcceptanceSignature" ADD COLUMN "mode" TEXT NOT NULL DEFAULT 'online', ADD COLUMN "paperId" TEXT;
ALTER TABLE "VehicleAcceptanceSignature" ADD CONSTRAINT "VehicleAcceptanceSignature_mode_valid" CHECK ("mode" IN ('online', 'paper'));
CREATE TABLE "VehicleAcceptancePaper" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "acceptanceId" TEXT NOT NULL REFERENCES "VehicleAcceptance"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "version" INTEGER NOT NULL CHECK ("version" > 0),
  "contentHash" TEXT NOT NULL,
  "roles" JSONB NOT NULL,
  "assetIds" JSONB NOT NULL,
  "signedAt" TIMESTAMP(3) NOT NULL,
  "originalLocation" TEXT NOT NULL,
  "pageCount" INTEGER NOT NULL CHECK ("pageCount" > 0 AND "pageCount" <= 100),
  "status" TEXT NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'approved', 'rejected')),
  "submittedById" TEXT NOT NULL,
  "reviewedById" TEXT,
  "reviewNote" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "VehicleAcceptancePaper_acceptanceId_version_status_idx" ON "VehicleAcceptancePaper"("acceptanceId", "version", "status");
ALTER TABLE "VehicleAcceptanceSignature" ADD CONSTRAINT "VehicleAcceptanceSignature_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "VehicleAcceptancePaper"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VehicleAcceptanceSignature" ADD CONSTRAINT "VehicleAcceptanceSignature_evidence_mode_valid" CHECK (("mode" = 'online' AND "paperId" IS NULL) OR ("mode" = 'paper' AND "paperId" IS NOT NULL));
