-- Additive migration: historical events remain intact and have no synthetic business attribution.
ALTER TABLE `MembershipEntitlement`
  ADD COLUMN `reservedQuantity` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `version` INTEGER NOT NULL DEFAULT 0;

ALTER TABLE `MembershipEntitlementEvent`
  ADD COLUMN `businessType` VARCHAR(64) NULL,
  ADD COLUMN `businessId` VARCHAR(191) NULL,
  ADD COLUMN `idempotencyKey` VARCHAR(191) NULL,
  ADD COLUMN `expectedVersion` INTEGER NULL;

CREATE UNIQUE INDEX `membership_entitlement_event_idempotency_key`
  ON `MembershipEntitlementEvent` (`entitlementId`, `idempotencyKey`);
CREATE INDEX `membership_entitlement_event_business_idx`
  ON `MembershipEntitlementEvent` (`entitlementId`, `businessType`, `businessId`);

ALTER TABLE `MembershipEntitlement`
  ADD CONSTRAINT `membership_entitlement_reserved_nonnegative` CHECK (`reservedQuantity` >= 0),
  ADD CONSTRAINT `membership_entitlement_version_nonnegative` CHECK (`version` >= 0);
