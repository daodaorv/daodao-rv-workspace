ALTER TABLE `ValueFee`
  CHANGE COLUMN `participatesInCommission` `excludeFromCommission` BOOLEAN NULL,
  DROP COLUMN `group`,
  DROP COLUMN `commissionExclusionReason`;
