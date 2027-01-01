-- AlterTable
ALTER TABLE `EnterpriseGuaranteeLedger` ADD COLUMN `authorizationExpiry` DATETIME(3) NULL,
    ADD COLUMN `authorizationId` VARCHAR(191) NULL,
    ADD COLUMN `authorizationStatus` VARCHAR(191) NULL,
    ADD COLUMN `authorizedById` VARCHAR(191) NULL,
    ADD COLUMN `paidAmount` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `poolKey` VARCHAR(191) NULL,
    ADD COLUMN `requestedById` VARCHAR(191) NULL,
    ADD COLUMN `version` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `EnterpriseRentalSubOrder` ADD COLUMN `actualReturnedAt` DATETIME(3) NULL,
    ADD COLUMN `trafficEvidence` JSON NULL,
    ADD COLUMN `vehicleEvidence` JSON NULL;

-- CreateTable
CREATE TABLE `EnterpriseGuaranteeEvent` (
    `id` VARCHAR(191) NOT NULL,
    `requestKey` VARCHAR(191) NOT NULL,
    `actorId` VARCHAR(191) NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `masterOrderId` VARCHAR(191) NOT NULL,
    `ledgerId` VARCHAR(191) NULL,
    `subOrderId` VARCHAR(191) NULL,
    `payload` JSON NOT NULL,
    `result` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `EnterpriseGuaranteeEvent_requestKey_key`(`requestKey`),
    INDEX `EnterpriseGuaranteeEvent_ledgerId_createdAt_idx`(`ledgerId`, `createdAt`),
    INDEX `EnterpriseGuaranteeEvent_masterOrderId_createdAt_idx`(`masterOrderId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `EnterpriseGuaranteeAllocation` (
    `id` VARCHAR(191) NOT NULL,
    `ledgerId` VARCHAR(191) NOT NULL,
    `movementId` VARCHAR(191) NOT NULL,
    `lotId` VARCHAR(191) NOT NULL,
    `paymentId` VARCHAR(191) NOT NULL,
    `amount` INTEGER NOT NULL,
    `deducted` INTEGER NOT NULL DEFAULT 0,
    `returned` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `EnterpriseGuaranteeAllocation_movementId_key`(`movementId`),
    UNIQUE INDEX `EnterpriseGuaranteeAllocation_ledgerId_lotId_key`(`ledgerId`, `lotId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateIndex
CREATE UNIQUE INDEX `EnterpriseGuaranteeLedger_poolKey_key` ON `EnterpriseGuaranteeLedger`(`poolKey`);

-- CreateIndex
CREATE UNIQUE INDEX `EnterpriseGuaranteeLedger_authorizationId_key` ON `EnterpriseGuaranteeLedger`(`authorizationId`);

-- AddForeignKey
ALTER TABLE `EnterpriseGuaranteeEvent` ADD CONSTRAINT `EnterpriseGuaranteeEvent_masterOrderId_fkey` FOREIGN KEY (`masterOrderId`) REFERENCES `EnterpriseMasterOrder`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EnterpriseGuaranteeAllocation` ADD CONSTRAINT `EnterpriseGuaranteeAllocation_ledgerId_fkey` FOREIGN KEY (`ledgerId`) REFERENCES `EnterpriseGuaranteeLedger`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EnterpriseGuaranteeAllocation` ADD CONSTRAINT `EnterpriseGuaranteeAllocation_movementId_fkey` FOREIGN KEY (`movementId`) REFERENCES `WalletFundingMovement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
