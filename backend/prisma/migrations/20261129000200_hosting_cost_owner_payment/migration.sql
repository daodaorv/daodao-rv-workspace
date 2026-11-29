ALTER TABLE `HostingCostCharge`
  ADD COLUMN `ownerConfirmationRequired` BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN `paymentMethod` VARCHAR(191) NULL,
  ADD COLUMN `serviceStatus` VARCHAR(191) NOT NULL DEFAULT 'pending',
  ADD COLUMN `serviceNote` TEXT NULL;

ALTER TABLE `HostingCostCharge` ALTER COLUMN `ownerConfirmationRequired` SET DEFAULT TRUE;
