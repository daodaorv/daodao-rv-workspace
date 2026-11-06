CREATE TABLE `OrderIncidentTopUp` (
  `id` VARCHAR(191) NOT NULL,
  `topUpNo` VARCHAR(191) NOT NULL,
  `orderId` VARCHAR(191) NOT NULL,
  `orderNo` LONGTEXT NOT NULL,
  `resolutionId` VARCHAR(191) NOT NULL,
  `accountId` VARCHAR(191) NOT NULL,
  `amount` INTEGER NOT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
  `paidAt` DATETIME(3) NULL,
  `expiresAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `OrderIncidentTopUp_topUpNo_key`(`topUpNo`),
  INDEX `OrderIncidentTopUp_orderId_status_createdAt_idx`(`orderId`,`status`,`createdAt`),
  INDEX `OrderIncidentTopUp_resolutionId_status_idx`(`resolutionId`,`status`),
  INDEX `OrderIncidentTopUp_accountId_status_createdAt_idx`(`accountId`,`status`,`createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

ALTER TABLE `OrderIncidentTopUp` ADD CONSTRAINT `OrderIncidentTopUp_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `OrderIncidentTopUp` ADD CONSTRAINT `OrderIncidentTopUp_resolutionId_fkey` FOREIGN KEY (`resolutionId`) REFERENCES `OrderIncidentResolutionLedger`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `OrderIncidentTopUp` ADD CONSTRAINT `OrderIncidentTopUp_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
