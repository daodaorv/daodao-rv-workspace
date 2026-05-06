-- Add minimal share/invite backend persistence.
ALTER TABLE "Account"
  ADD COLUMN IF NOT EXISTS "inviteCode" TEXT,
  ADD COLUMN IF NOT EXISTS "referredById" TEXT,
  ADD COLUMN IF NOT EXISTS "referredAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "Account_inviteCode_key"
  ON "Account"("inviteCode");

CREATE INDEX IF NOT EXISTS "Account_referredById_createdAt_idx"
  ON "Account"("referredById", "createdAt");

ALTER TABLE "Account"
  ADD CONSTRAINT "Account_referredById_fkey"
  FOREIGN KEY ("referredById") REFERENCES "Account"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ShareRecord" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "scene" TEXT NOT NULL,
  "method" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "shareTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "viewCount" INTEGER NOT NULL DEFAULT 0,
  "conversionCount" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ShareRecord_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ShareRecord_accountId_shareTime_idx"
  ON "ShareRecord"("accountId", "shareTime");
CREATE INDEX IF NOT EXISTS "ShareRecord_scene_businessId_shareTime_idx"
  ON "ShareRecord"("scene", "businessId", "shareTime");

ALTER TABLE "ShareRecord"
  ADD CONSTRAINT "ShareRecord_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "Account"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ShareViewLog" (
  "id" TEXT NOT NULL,
  "shareRecordId" TEXT NOT NULL,
  "viewerAccountId" TEXT,
  "scene" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "shareFromId" TEXT NOT NULL,
  "viewTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShareViewLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ShareViewLog_shareRecordId_viewTime_idx"
  ON "ShareViewLog"("shareRecordId", "viewTime");
CREATE INDEX IF NOT EXISTS "ShareViewLog_shareFromId_viewTime_idx"
  ON "ShareViewLog"("shareFromId", "viewTime");

ALTER TABLE "ShareViewLog"
  ADD CONSTRAINT "ShareViewLog_shareRecordId_fkey"
  FOREIGN KEY ("shareRecordId") REFERENCES "ShareRecord"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ShareAchievementDefinition" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "icon" TEXT NOT NULL,
  "target" INTEGER NOT NULL,
  "sort" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ShareAchievementDefinition_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InviteRewardLedger" (
  "id" TEXT NOT NULL,
  "inviterAccountId" TEXT NOT NULL,
  "invitedAccountId" TEXT NOT NULL,
  "rewardAmount" INTEGER NOT NULL DEFAULT 0,
  "rewardStatus" TEXT NOT NULL DEFAULT 'pending',
  "rewardSource" TEXT NOT NULL DEFAULT 'register',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InviteRewardLedger_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "InviteRewardLedger_invitedAccountId_key"
  ON "InviteRewardLedger"("invitedAccountId");
CREATE INDEX IF NOT EXISTS "InviteRewardLedger_inviterAccountId_createdAt_idx"
  ON "InviteRewardLedger"("inviterAccountId", "createdAt");