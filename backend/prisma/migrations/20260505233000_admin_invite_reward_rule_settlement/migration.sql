CREATE TABLE IF NOT EXISTS "InviteRewardRule" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "triggerEvent" TEXT NOT NULL,
  "rewardType" TEXT NOT NULL DEFAULT 'cash',
  "rewardAmount" INTEGER NOT NULL DEFAULT 0,
  "couponId" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "limitPerInviter" INTEGER,
  "sort" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InviteRewardRule_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "InviteRewardRule_triggerEvent_active_sort_idx"
  ON "InviteRewardRule"("triggerEvent", "active", "sort");
CREATE INDEX IF NOT EXISTS "InviteRewardRule_couponId_idx"
  ON "InviteRewardRule"("couponId");

ALTER TABLE "InviteRewardRule"
  ADD CONSTRAINT "InviteRewardRule_couponId_fkey"
  FOREIGN KEY ("couponId") REFERENCES "Coupon"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "InviteRewardLedger"
  ADD COLUMN IF NOT EXISTS "rewardType" TEXT NOT NULL DEFAULT 'cash',
  ADD COLUMN IF NOT EXISTS "ruleId" TEXT,
  ADD COLUMN IF NOT EXISTS "couponId" TEXT,
  ADD COLUMN IF NOT EXISTS "orderId" TEXT,
  ADD COLUMN IF NOT EXISTS "orderNo" TEXT,
  ADD COLUMN IF NOT EXISTS "settledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "riskStatus" TEXT NOT NULL DEFAULT 'clear';

DROP INDEX IF EXISTS "InviteRewardLedger_invitedAccountId_key";

CREATE UNIQUE INDEX IF NOT EXISTS "InviteRewardLedger_invitedAccountId_rewardSource_key"
  ON "InviteRewardLedger"("invitedAccountId", "rewardSource");
CREATE INDEX IF NOT EXISTS "InviteRewardLedger_rewardSource_rewardStatus_createdAt_idx"
  ON "InviteRewardLedger"("rewardSource", "rewardStatus", "createdAt");
CREATE INDEX IF NOT EXISTS "InviteRewardLedger_orderId_idx"
  ON "InviteRewardLedger"("orderId");

INSERT INTO "InviteRewardRule" (
  "id",
  "name",
  "triggerEvent",
  "rewardType",
  "rewardAmount",
  "active",
  "limitPerInviter",
  "sort",
  "updatedAt"
) VALUES (
  'invite-rule-register-default',
  'Registration invite reward',
  'register',
  'cash',
  500,
  true,
  1000,
  1,
  CURRENT_TIMESTAMP
) ON CONFLICT ("id") DO NOTHING;
