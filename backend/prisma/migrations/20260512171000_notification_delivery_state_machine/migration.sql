-- AlterTable
ALTER TABLE "NotificationMessage" ADD COLUMN "failureReason" TEXT;
ALTER TABLE "NotificationMessage" ADD COLUMN "retryCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "NotificationMessage" ADD COLUMN "lastRetriedAt" TIMESTAMP(3);
