CREATE TABLE `HostingCostCharge` (
  `id` VARCHAR(191) NOT NULL,
  `chargeNo` VARCHAR(191) NOT NULL,
  `bindingId` VARCHAR(191) NOT NULL,
  `ownerId` VARCHAR(191) NOT NULL,
  `vehicleId` VARCHAR(191) NOT NULL,
  `orderId` VARCHAR(191) NULL,
  `costType` VARCHAR(191) NOT NULL,
  `amount` INTEGER NOT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
  `reason` LONGTEXT NOT NULL,
  `paidAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `HostingCostCharge_chargeNo_key`(`chargeNo`),
  INDEX `HostingCostCharge_bindingId_status_createdAt_idx`(`bindingId`,`status`,`createdAt`),
  INDEX `HostingCostCharge_ownerId_status_createdAt_idx`(`ownerId`,`status`,`createdAt`),
  INDEX `HostingCostCharge_vehicleId_createdAt_idx`(`vehicleId`,`createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
ALTER TABLE `HostingCostCharge` ADD CONSTRAINT `HostingCostCharge_bindingId_fkey` FOREIGN KEY (`bindingId`) REFERENCES `HostingVehicleBinding`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `HostingCostCharge` ADD CONSTRAINT `HostingCostCharge_ownerId_fkey` FOREIGN KEY (`ownerId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `HostingCostCharge` ADD CONSTRAINT `HostingCostCharge_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `HostingCostCharge` ADD CONSTRAINT `HostingCostCharge_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
