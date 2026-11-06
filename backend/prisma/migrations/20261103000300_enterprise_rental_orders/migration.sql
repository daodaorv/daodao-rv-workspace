CREATE TABLE `EnterpriseMasterOrder` (
  `id` VARCHAR(191) NOT NULL,
  `masterOrderNo` VARCHAR(191) NOT NULL,
  `accountId` VARCHAR(191) NOT NULL,
  `enterpriseRequestId` VARCHAR(191) NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
  `contractStatus` VARCHAR(191) NOT NULL DEFAULT 'pending',
  `creditStatus` VARCHAR(191) NOT NULL DEFAULT 'not_required',
  `paymentStatus` VARCHAR(191) NOT NULL DEFAULT 'unpaid',
  `totalAmount` INTEGER NOT NULL DEFAULT 0,
  `actualAmount` INTEGER NOT NULL DEFAULT 0,
  `paidAmount` INTEGER NOT NULL DEFAULT 0,
  `guaranteeAmount` INTEGER NOT NULL DEFAULT 0,
  `invoiceStatus` VARCHAR(191) NOT NULL DEFAULT 'pending',
  `contractSnapshot` JSON NULL,
  `vehicleSnapshot` JSON NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `EnterpriseMasterOrder_masterOrderNo_key`(`masterOrderNo`),
  INDEX `EnterpriseMasterOrder_accountId_status_createdAt_idx`(`accountId`,`status`,`createdAt`),
  INDEX `EnterpriseMasterOrder_enterpriseRequestId_idx`(`enterpriseRequestId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

CREATE TABLE `EnterpriseRentalSubOrder` (
  `id` VARCHAR(191) NOT NULL,
  `subOrderNo` VARCHAR(191) NOT NULL,
  `masterOrderId` VARCHAR(191) NOT NULL,
  `orderId` VARCHAR(191) NULL,
  `vehicleId` VARCHAR(191) NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
  `inventoryStatus` VARCHAR(191) NOT NULL DEFAULT 'pending',
  `quoteAmount` INTEGER NOT NULL DEFAULT 0,
  `actualAmount` INTEGER NOT NULL DEFAULT 0,
  `refundAmount` INTEGER NOT NULL DEFAULT 0,
  `vehicleSnapshot` JSON NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `EnterpriseRentalSubOrder_subOrderNo_key`(`subOrderNo`),
  INDEX `EnterpriseRentalSubOrder_masterOrderId_status_idx`(`masterOrderId`,`status`),
  INDEX `EnterpriseRentalSubOrder_orderId_idx`(`orderId`),
  INDEX `EnterpriseRentalSubOrder_vehicleId_inventoryStatus_idx`(`vehicleId`,`inventoryStatus`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

ALTER TABLE `EnterpriseMasterOrder` ADD CONSTRAINT `EnterpriseMasterOrder_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `EnterpriseMasterOrder` ADD CONSTRAINT `EnterpriseMasterOrder_enterpriseRequestId_fkey` FOREIGN KEY (`enterpriseRequestId`) REFERENCES `EnterpriseBookingRequest`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `EnterpriseRentalSubOrder` ADD CONSTRAINT `EnterpriseRentalSubOrder_masterOrderId_fkey` FOREIGN KEY (`masterOrderId`) REFERENCES `EnterpriseMasterOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `EnterpriseRentalSubOrder` ADD CONSTRAINT `EnterpriseRentalSubOrder_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `EnterpriseRentalSubOrder` ADD CONSTRAINT `EnterpriseRentalSubOrder_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
