ALTER TABLE `VehicleCostRecord`
  ADD COLUMN `pricingMode` VARCHAR(191) NOT NULL DEFAULT 'fixed',
  ADD COLUMN `rateBps` INT NULL,
  ADD COLUMN `priority` INT NOT NULL DEFAULT 0;

CREATE INDEX `VehicleCostRecord_vehicleId_priority_idx` ON `VehicleCostRecord`(`vehicleId`, `priority`);
