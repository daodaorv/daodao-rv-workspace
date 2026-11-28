CREATE TABLE `HostingChargeAuthorization` (
  `id` VARCHAR(191) NOT NULL,
  `ownerId` VARCHAR(191) NOT NULL,
  `bindingId` VARCHAR(191) NOT NULL,
  `vehicleId` VARCHAR(191) NOT NULL,
  `costType` VARCHAR(191) NOT NULL,
  `amount` INTEGER NOT NULL,
  `remainingAmount` INTEGER NOT NULL,
  `authorizedAt` DATETIME(3) NOT NULL,
  `expiresAt` DATETIME(3) NOT NULL,
  `revokedAt` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  INDEX `HostingChargeAuthorization_bindingId_costType_revokedAt_idx` (`bindingId`,`costType`,`revokedAt`),
  CONSTRAINT `HostingChargeAuthorization_bindingId_fkey` FOREIGN KEY (`bindingId`) REFERENCES `HostingVehicleBinding`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
ALTER TABLE `HostingCostCharge` ADD COLUMN `authorizationId` VARCHAR(191) NULL,
  ADD CONSTRAINT `HostingCostCharge_authorizationId_fkey` FOREIGN KEY (`authorizationId`) REFERENCES `HostingChargeAuthorization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
