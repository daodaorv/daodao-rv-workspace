CREATE TABLE IF NOT EXISTS "NotificationTemplate" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "channel" TEXT NOT NULL DEFAULT 'in_app',
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "sort" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NotificationTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NotificationMessage" (
  "id" TEXT NOT NULL,
  "templateId" TEXT,
  "recipientAccountId" TEXT,
  "storeId" TEXT,
  "type" TEXT NOT NULL,
  "channel" TEXT NOT NULL DEFAULT 'in_app',
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'sent',
  "readAt" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NotificationMessage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "NotificationTemplate_code_key"
  ON "NotificationTemplate"("code");
CREATE INDEX IF NOT EXISTS "NotificationTemplate_type_active_sort_idx"
  ON "NotificationTemplate"("type", "active", "sort");
CREATE INDEX IF NOT EXISTS "NotificationTemplate_channel_active_idx"
  ON "NotificationTemplate"("channel", "active");

CREATE INDEX IF NOT EXISTS "NotificationMessage_recipientAccountId_status_createdAt_idx"
  ON "NotificationMessage"("recipientAccountId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "NotificationMessage_recipientAccountId_readAt_createdAt_idx"
  ON "NotificationMessage"("recipientAccountId", "readAt", "createdAt");
CREATE INDEX IF NOT EXISTS "NotificationMessage_storeId_createdAt_idx"
  ON "NotificationMessage"("storeId", "createdAt");
CREATE INDEX IF NOT EXISTS "NotificationMessage_type_status_createdAt_idx"
  ON "NotificationMessage"("type", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "NotificationMessage_templateId_createdAt_idx"
  ON "NotificationMessage"("templateId", "createdAt");

ALTER TABLE "NotificationMessage"
  ADD CONSTRAINT "NotificationMessage_templateId_fkey"
  FOREIGN KEY ("templateId") REFERENCES "NotificationTemplate"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "NotificationMessage"
  ADD CONSTRAINT "NotificationMessage_recipientAccountId_fkey"
  FOREIGN KEY ("recipientAccountId") REFERENCES "Account"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "NotificationMessage"
  ADD CONSTRAINT "NotificationMessage_storeId_fkey"
  FOREIGN KEY ("storeId") REFERENCES "Store"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "NotificationTemplate" (
  "id",
  "code",
  "name",
  "type",
  "channel",
  "title",
  "content",
  "active",
  "sort",
  "updatedAt"
) VALUES (
  'notification-template-order-payment-success',
  'order_payment_success',
  'Order payment success',
  'order',
  'in_app',
  'Payment received',
  'Order {{orderNo}} payment was received.',
  true,
  1,
  CURRENT_TIMESTAMP
) ON CONFLICT ("code") DO NOTHING;
