ALTER TABLE "CrowdfundingSubscription"
ADD COLUMN "riskDisclosureVersion" TEXT,
ADD COLUMN "riskConfirmedAt" TIMESTAMP(3),
ADD COLUMN "riskConfirmText" TEXT,
ADD COLUMN "suitabilityAnswers" JSONB;

CREATE INDEX "CrowdfundingSubscription_riskDisclosureVersion_riskConfirmedAt_idx"
ON "CrowdfundingSubscription"("riskDisclosureVersion", "riskConfirmedAt");
