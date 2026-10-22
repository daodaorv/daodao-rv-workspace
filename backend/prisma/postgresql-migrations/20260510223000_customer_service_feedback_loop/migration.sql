ALTER TABLE "UserFeedbackTicket"
  ADD COLUMN "tags" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "linkedOrderId" TEXT,
  ADD COLUMN "linkedVehicleId" TEXT,
  ADD COLUMN "linkedAftersaleId" TEXT,
  ADD COLUMN "firstResponseDueAt" TIMESTAMP(3),
  ADD COLUMN "firstRespondedAt" TIMESTAMP(3),
  ADD COLUMN "quickReplyId" TEXT;

UPDATE "UserFeedbackTicket"
SET "firstResponseDueAt" = "createdAt" + INTERVAL '4 hours'
WHERE "firstResponseDueAt" IS NULL;

CREATE INDEX "UserFeedbackTicket_assigneeId_status_updatedAt_idx" ON "UserFeedbackTicket"("assigneeId", "status", "updatedAt");
CREATE INDEX "UserFeedbackTicket_firstResponseDueAt_status_idx" ON "UserFeedbackTicket"("firstResponseDueAt", "status");


UPDATE "AdminRolePermission"
SET "permissions" = CASE
  WHEN ("permissions"::jsonb ? 'content.customer_service.manage') THEN "permissions"::jsonb
  ELSE "permissions"::jsonb || '["content.customer_service.manage"]'::jsonb
END
WHERE "roleCode" IN ('pc_admin', 'content_admin');
