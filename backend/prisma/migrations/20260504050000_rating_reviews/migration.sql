CREATE TABLE "RatingReview" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "targetName" TEXT NOT NULL,
  "rating" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "images" JSONB NOT NULL,
  "tags" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
  "rewardPoints" INTEGER NOT NULL DEFAULT 0,
  "replyContent" TEXT,
  "replyCreatedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RatingReview_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RatingReview_accountId_createdAt_idx" ON "RatingReview"("accountId", "createdAt");
CREATE INDEX "RatingReview_orderId_idx" ON "RatingReview"("orderId");
CREATE INDEX "RatingReview_type_createdAt_idx" ON "RatingReview"("type", "createdAt");

ALTER TABLE "RatingReview"
  ADD CONSTRAINT "RatingReview_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;