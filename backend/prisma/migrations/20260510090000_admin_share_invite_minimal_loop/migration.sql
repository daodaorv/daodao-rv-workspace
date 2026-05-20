ALTER TABLE "InviteRewardRule"
  ADD COLUMN IF NOT EXISTS "startsAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "endsAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "audienceType" TEXT NOT NULL DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS "channelParams" JSONB NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS "InviteRewardRule_active_startsAt_endsAt_idx"
  ON "InviteRewardRule"("active", "startsAt", "endsAt");
CREATE INDEX IF NOT EXISTS "InviteRewardRule_audienceType_active_idx"
  ON "InviteRewardRule"("audienceType", "active");
