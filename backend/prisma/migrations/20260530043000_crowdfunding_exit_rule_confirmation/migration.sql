ALTER TABLE "CrowdfundingShareListing"
ADD COLUMN "exitRuleVersion" TEXT,
ADD COLUMN "exitConfirmedAt" TIMESTAMP(3),
ADD COLUMN "exitConfirmText" TEXT;

CREATE INDEX "CrowdfundingShareListing_exitRuleVersion_exitConfirmedAt_idx"
ON "CrowdfundingShareListing"("exitRuleVersion", "exitConfirmedAt");
