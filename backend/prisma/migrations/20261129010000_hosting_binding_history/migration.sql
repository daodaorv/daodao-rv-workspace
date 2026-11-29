-- A virtual generated column preserves the cascading foreign key on vehicleId.
ALTER TABLE `HostingVehicleBinding`
  ADD COLUMN `unclosedVehicleId` VARCHAR(191)
    GENERATED ALWAYS AS (CASE WHEN `status` <> 'terminated' THEN `vehicleId` ELSE NULL END) VIRTUAL;
ALTER TABLE `HostingVehicleBinding`
  ADD UNIQUE INDEX `HostingVehicleBinding_owner_unclosed_key` (`accountId`, `unclosedVehicleId`);
ALTER TABLE `HostingVehicleBinding`
  DROP INDEX `HostingVehicleBinding_accountId_vehicleId_key`;

ALTER TABLE `HostingOwnerCarApplication` ADD COLUMN `revenueSharePercent` INTEGER NULL;
