CREATE TABLE `EnterpriseGuaranteeLedger` (
  `id` VARCHAR(191) NOT NULL,
  `guaranteeNo` VARCHAR(191) NOT NULL,
  `masterOrderId` VARCHAR(191) NOT NULL,
  `accountId` VARCHAR(191) NOT NULL,
  `guaranteeType` VARCHAR(191) NOT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
  `amount` INTEGER NOT NULL DEFAULT 0,
  `frozenAmount` INTEGER NOT NULL DEFAULT 0,
  `deductedAmount` INTEGER NOT NULL DEFAULT 0,
  `releasedAmount` INTEGER NOT NULL DEFAULT 0,
  `reason` LONGTEXT NOT NULL,
  `operatedAt` DATETIME(3) NULL,
  `operatedById` VARCHAR(191) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `EnterpriseGuaranteeLedger_guaranteeNo_key`(`guaranteeNo`),
  INDEX `EnterpriseGuaranteeLedger_masterOrderId_status_createdAt_idx`(`masterOrderId`,`status`,`createdAt`),
  INDEX `EnterpriseGuaranteeLedger_accountId_status_createdAt_idx`(`accountId`,`status`,`createdAt`),
  INDEX `EnterpriseGuaranteeLedger_guaranteeType_status_createdAt_idx`(`guaranteeType`,`status`,`createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
ALTER TABLE `EnterpriseGuaranteeLedger` ADD CONSTRAINT `EnterpriseGuaranteeLedger_masterOrderId_fkey` FOREIGN KEY (`masterOrderId`) REFERENCES `EnterpriseMasterOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `EnterpriseGuaranteeLedger` ADD CONSTRAINT `EnterpriseGuaranteeLedger_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
