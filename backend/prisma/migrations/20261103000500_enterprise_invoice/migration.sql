CREATE TABLE `EnterpriseInvoice` (
  `id` VARCHAR(191) NOT NULL,
  `invoiceNo` VARCHAR(191) NOT NULL,
  `masterOrderId` VARCHAR(191) NOT NULL,
  `accountId` VARCHAR(191) NOT NULL,
  `amount` INTEGER NOT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
  `detailSnapshot` JSON NOT NULL,
  `issuedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `EnterpriseInvoice_invoiceNo_key`(`invoiceNo`),
  INDEX `EnterpriseInvoice_masterOrderId_status_idx`(`masterOrderId`,`status`),
  INDEX `EnterpriseInvoice_accountId_createdAt_idx`(`accountId`,`createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
ALTER TABLE `EnterpriseInvoice` ADD CONSTRAINT `EnterpriseInvoice_masterOrderId_fkey` FOREIGN KEY (`masterOrderId`) REFERENCES `EnterpriseMasterOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `EnterpriseInvoice` ADD CONSTRAINT `EnterpriseInvoice_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
