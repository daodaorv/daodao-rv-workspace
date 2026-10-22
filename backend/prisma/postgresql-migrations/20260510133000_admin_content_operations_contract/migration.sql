CREATE TABLE "AgreementVersion" (
  "id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "summary" TEXT,
  "content" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "effectiveAt" TIMESTAMP(3),
  "publishedAt" TIMESTAMP(3),
  "createdById" TEXT,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AgreementVersion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AgreementVersion_type_version_key" ON "AgreementVersion"("type", "version");
CREATE INDEX "AgreementVersion_type_status_effectiveAt_idx" ON "AgreementVersion"("type", "status", "effectiveAt");
CREATE INDEX "AgreementVersion_status_updatedAt_idx" ON "AgreementVersion"("status", "updatedAt");

CREATE TABLE "CommunityTopic" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "sort" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CommunityTopic_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CommunityTopic_name_key" ON "CommunityTopic"("name");
CREATE INDEX "CommunityTopic_active_sort_idx" ON "CommunityTopic"("active", "sort");
CREATE INDEX "CommunityTopic_updatedAt_idx" ON "CommunityTopic"("updatedAt");

CREATE TABLE "CommunityRecommendation" (
  "id" TEXT NOT NULL,
  "slot" TEXT NOT NULL,
  "postId" TEXT NOT NULL,
  "title" TEXT,
  "reason" TEXT,
  "sort" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "startsAt" TIMESTAMP(3),
  "endsAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CommunityRecommendation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CommunityRecommendation_slot_postId_key" ON "CommunityRecommendation"("slot", "postId");
CREATE INDEX "CommunityRecommendation_slot_active_sort_idx" ON "CommunityRecommendation"("slot", "active", "sort");
CREATE INDEX "CommunityRecommendation_postId_active_idx" ON "CommunityRecommendation"("postId", "active");

CREATE TABLE "UserFeedbackTicket" (
  "id" TEXT NOT NULL,
  "accountId" TEXT,
  "source" TEXT NOT NULL DEFAULT 'miniprogram',
  "category" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "contactPhone" TEXT,
  "images" JSONB NOT NULL DEFAULT '[]',
  "status" TEXT NOT NULL DEFAULT 'pending',
  "priority" TEXT NOT NULL DEFAULT 'normal',
  "assigneeId" TEXT,
  "handledById" TEXT,
  "handledAt" TIMESTAMP(3),
  "handleRemark" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserFeedbackTicket_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "UserFeedbackTicket_status_priority_createdAt_idx" ON "UserFeedbackTicket"("status", "priority", "createdAt");
CREATE INDEX "UserFeedbackTicket_accountId_createdAt_idx" ON "UserFeedbackTicket"("accountId", "createdAt");
CREATE INDEX "UserFeedbackTicket_category_status_createdAt_idx" ON "UserFeedbackTicket"("category", "status", "createdAt");