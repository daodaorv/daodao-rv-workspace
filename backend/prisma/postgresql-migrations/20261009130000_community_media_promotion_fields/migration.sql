ALTER TABLE "CommunityPost"
  ADD COLUMN "mediaStatus" TEXT NOT NULL DEFAULT 'ready',
  ADD COLUMN "mediaOperationKey" TEXT;

CREATE UNIQUE INDEX "CommunityPost_mediaOperationKey_key"
  ON "CommunityPost"("mediaOperationKey");

ALTER TABLE "MediaPromotionJob"
  ADD COLUMN "requestHash" TEXT;
