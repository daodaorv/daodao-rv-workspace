-- AlterTable
ALTER TABLE "Account"
ADD COLUMN "inviteRelationStatus" TEXT NOT NULL DEFAULT 'active',
ADD COLUMN "inviteRelationRemark" TEXT,
ADD COLUMN "inviteRelationUpdatedAt" TIMESTAMP(3),
ADD COLUMN "inviteRelationUpdatedById" TEXT;

-- CreateIndex
CREATE INDEX "Account_referredById_inviteRelationStatus_createdAt_idx" ON "Account"("referredById", "inviteRelationStatus", "createdAt");

-- CreateIndex
CREATE INDEX "Account_inviteRelationStatus_inviteRelationUpdatedAt_idx" ON "Account"("inviteRelationStatus", "inviteRelationUpdatedAt");
