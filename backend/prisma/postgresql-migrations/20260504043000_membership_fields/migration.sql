ALTER TABLE "Account"
  ADD COLUMN "memberTagName" TEXT,
  ADD COLUMN "memberStartedAt" TIMESTAMP(3),
  ADD COLUMN "memberEndsAt" TIMESTAMP(3),
  ADD COLUMN "memberAutoRenew" BOOLEAN NOT NULL DEFAULT false;