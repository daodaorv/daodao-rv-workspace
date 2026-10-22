-- AlterTable
ALTER TABLE "OrderIncidentExpenseReview"
ADD COLUMN "taxValidationStatus" TEXT NOT NULL DEFAULT 'unchecked',
ADD COLUMN "taxValidationRemark" TEXT,
ADD COLUMN "taxValidationAttachments" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "taxValidatedAt" TIMESTAMP(3),
ADD COLUMN "taxValidatedById" TEXT;

-- CreateIndex
CREATE INDEX "OrderIncidentExpenseReview_taxValidationStatus_createdAt_idx" ON "OrderIncidentExpenseReview"("taxValidationStatus", "createdAt");
