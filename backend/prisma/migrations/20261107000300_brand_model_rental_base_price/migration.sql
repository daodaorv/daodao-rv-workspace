ALTER TABLE `BrandModelProfile`
  ADD COLUMN `rentalBasePriceCents` INTEGER NOT NULL DEFAULT 0;

-- Development data: one model has one price. Use the lowest existing vehicle price
-- when several vehicles of the same model previously had different prices.
UPDATE `BrandModelProfile` p
JOIN (
  SELECT `brandModelProfileId`, MIN(`rentalBasePriceCents`) AS `price`
  FROM `Vehicle`
  WHERE `brandModelProfileId` IS NOT NULL
  GROUP BY `brandModelProfileId`
) v ON v.`brandModelProfileId` = p.`id`
SET p.`rentalBasePriceCents` = v.`price`;

UPDATE `BrandModelProfile` p
JOIN (
  SELECT `brand`, `model`, `vehicleType`, MIN(`rentalBasePriceCents`) AS `price`
  FROM `Vehicle`
  GROUP BY `brand`, `model`, `vehicleType`
) v ON v.`brand` = p.`brand` AND v.`model` = p.`model` AND v.`vehicleType` = p.`vehicleType`
SET p.`rentalBasePriceCents` = v.`price`
WHERE NOT EXISTS (SELECT 1 FROM `Vehicle` linked WHERE linked.`brandModelProfileId` = p.`id`);

INSERT INTO `BrandModelProfile` (
  `id`, `brand`, `model`, `vehicleType`, `rentalBasePriceCents`,
  `images`, `seats`, `beds`, `dimensions`, `fuelType`, `transmission`,
  `features`, `parameters`, `richContent`, `status`, `createdAt`, `updatedAt`
)
SELECT CONCAT('vehicle-model-', v.`id`), v.`brand`, v.`model`, v.`vehicleType`, prices.`price`,
  v.`images`, v.`seats`, v.`beds`, v.`dimensions`, v.`fuelType`, v.`transmission`,
  v.`features`, v.`parameters`, v.`richContent`, 'active', NOW(3), NOW(3)
FROM (
  SELECT `brand`, `model`, `vehicleType`, MIN(`id`) AS `firstId`, MIN(`rentalBasePriceCents`) AS `price`
  FROM `Vehicle`
  GROUP BY `brand`, `model`, `vehicleType`
) prices
JOIN `Vehicle` v ON v.`id` = prices.`firstId`
WHERE NOT EXISTS (
  SELECT 1 FROM `BrandModelProfile` p WHERE p.`brand` = prices.`brand` AND p.`model` = prices.`model` AND p.`vehicleType` = prices.`vehicleType`
);

UPDATE `Vehicle` v
JOIN (
  SELECT `brand`, `model`, `vehicleType`, MIN(`id`) AS `profileId`
  FROM `BrandModelProfile`
  GROUP BY `brand`, `model`, `vehicleType`
) p ON p.`brand` = v.`brand` AND p.`model` = v.`model` AND p.`vehicleType` = v.`vehicleType`
SET v.`brandModelProfileId` = p.`profileId`
WHERE v.`brandModelProfileId` IS NULL;

ALTER TABLE `BrandModelProfile`
  ADD CONSTRAINT `BrandModelProfile_rentalBasePriceCents_nonnegative` CHECK (`rentalBasePriceCents` >= 0);
ALTER TABLE `Vehicle` DROP CHECK `Vehicle_rentalBasePriceCents_nonnegative`;
ALTER TABLE `Vehicle` DROP COLUMN `rentalBasePriceCents`;
