-- AlterTable
ALTER TABLE "Account"
ADD COLUMN "riskLevel" TEXT NOT NULL DEFAULT 'normal',
ADD COLUMN "riskTags" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "riskRemark" TEXT,
ADD COLUMN "riskUpdatedAt" TIMESTAMP(3),
ADD COLUMN "riskUpdatedById" TEXT;

-- CreateIndex
CREATE INDEX "Account_riskLevel_riskUpdatedAt_idx" ON "Account"("riskLevel", "riskUpdatedAt");
