CREATE TABLE `VehicleRentalPriceRuleTarget` (
  `id` VARCHAR(191) NOT NULL,
  `ruleId` VARCHAR(191) NOT NULL,
  `targetKey` VARCHAR(191) NOT NULL,
  `cityId` VARCHAR(191) NULL,
  `storeId` VARCHAR(191) NULL,
  `brandModelProfileId` VARCHAR(191) NULL,
  `vehicleId` VARCHAR(191) NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `VPriceTarget_unique` (`ruleId`, `targetKey`),
  INDEX `VPriceTarget_rule_idx` (`ruleId`),
  CONSTRAINT `VPriceTarget_rule_fk` FOREIGN KEY (`ruleId`) REFERENCES `VehicleRentalPriceRule`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Existing draft rows become one-target strategy groups. T is nationwide and has no targets.
INSERT INTO `VehicleRentalPriceRuleTarget`
  (`id`, `ruleId`, `targetKey`, `cityId`, `storeId`, `brandModelProfileId`, `vehicleId`)
SELECT `id`, `id`, SHA2(CONCAT(COALESCE(`cityId`, ''), ':', COALESCE(`storeId`, ''), ':', COALESCE(`brandModelProfileId`, ''), ':', COALESCE(`vehicleId`, '')), 256),
  `cityId`, `storeId`, `brandModelProfileId`, `vehicleId`
FROM `VehicleRentalPriceRule`
WHERE `kind` <> 'time_factor';

-- Only rows with the same creation/update instant and identical shared fields can
-- represent one original batch. A duplicate target aborts on VPriceTarget_unique.
CREATE TEMPORARY TABLE `PriceRuleGroupMap` AS
SELECT r.`id` AS `sourceId`, (
  SELECT MIN(p.`id`) FROM `VehicleRentalPriceRule` p
  WHERE p.`kind` = r.`kind`
    AND p.`createdAt` = r.`createdAt` AND p.`updatedAt` = r.`updatedAt`
    AND BINARY p.`name` = BINARY r.`name`
    AND p.`startDate` <=> r.`startDate` AND p.`endDate` <=> r.`endDate`
    AND p.`factorBasisPoints` <=> r.`factorBasisPoints`
    AND p.`amountCents` <=> r.`amountCents` AND p.`version` = r.`version`
    AND p.`active` = r.`active` AND BINARY p.`reason` = BINARY r.`reason`
    AND BINARY p.`createdById` = BINARY r.`createdById`
) AS `canonicalId`
FROM `VehicleRentalPriceRule` r WHERE r.`kind` <> 'time_factor';

UPDATE `VehicleRentalPriceRuleTarget` t
JOIN `PriceRuleGroupMap` m ON m.`sourceId` = t.`ruleId`
SET t.`ruleId` = m.`canonicalId`
WHERE m.`sourceId` <> m.`canonicalId`;

DELETE r FROM `VehicleRentalPriceRule` r
JOIN `PriceRuleGroupMap` m ON m.`sourceId` = r.`id`
WHERE m.`sourceId` <> m.`canonicalId`;
DROP TEMPORARY TABLE `PriceRuleGroupMap`;

ALTER TABLE `VehicleRentalPriceRule`
  DROP INDEX `VPriceRule_scope_idx`,
  DROP COLUMN `cityId`,
  DROP COLUMN `storeId`,
  DROP COLUMN `brandModelProfileId`,
  DROP COLUMN `vehicleId`;
