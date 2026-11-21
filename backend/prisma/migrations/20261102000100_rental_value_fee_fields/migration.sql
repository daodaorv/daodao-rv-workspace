ALTER TABLE `ValueFee`
  ADD COLUMN `group` VARCHAR(191) NULL,
  ADD COLUMN `quantityUnit` VARCHAR(191) NULL,
  ADD COLUMN `maxQuantity` INTEGER NULL,
  ADD COLUMN `participatesInCommission` BOOLEAN NULL,
  ADD COLUMN `commissionExclusionReason` LONGTEXT NULL;

CREATE INDEX `ValueFee_businessLine_group_status_idx` ON `ValueFee`(`businessLine`, `group`, `status`);
