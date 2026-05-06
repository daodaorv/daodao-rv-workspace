-- AlterTable
ALTER TABLE "Store"
  ADD COLUMN "serviceCapabilities" JSONB,
  ADD COLUMN "serviceFeeRules" JSONB,
  ADD COLUMN "crossStoreReturnRules" JSONB,
  ADD COLUMN "notificationReceivers" JSONB,
  ADD COLUMN "defaultAssignees" JSONB;
