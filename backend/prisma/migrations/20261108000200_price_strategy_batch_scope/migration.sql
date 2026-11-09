ALTER TABLE `VehicleRentalPriceRule`
  ADD COLUMN `storeId` VARCHAR(191) NULL;

CREATE INDEX `VPriceRule_scope_idx`
  ON `VehicleRentalPriceRule`(`cityId`, `storeId`, `brandModelProfileId`, `vehicleId`, `active`);
DROP INDEX `VehicleRentalPriceRule_cityId_brandModelProfileId_vehicleId_idx` ON `VehicleRentalPriceRule`;

ALTER TABLE `RentalCalendarMarker`
  ADD COLUMN `startDate` VARCHAR(191) NULL,
  ADD COLUMN `endDate` VARCHAR(191) NULL;
UPDATE `RentalCalendarMarker` SET `startDate` = `date`, `endDate` = `date`;
ALTER TABLE `RentalCalendarMarker`
  MODIFY COLUMN `startDate` VARCHAR(191) NOT NULL,
  MODIFY COLUMN `endDate` VARCHAR(191) NOT NULL,
  DROP COLUMN `date`;
CREATE INDEX `RentalCalendarMarker_startDate_endDate_idx` ON `RentalCalendarMarker`(`startDate`, `endDate`);
