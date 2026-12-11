-- CreateTable
CREATE TABLE `HandoffServiceOrder` (
    `id` VARCHAR(191) NOT NULL,
    `source` VARCHAR(16) NOT NULL,
    `platformOrderId` VARCHAR(191) COLLATE utf8mb4_bin NULL,
    `externalOrderNo` VARCHAR(191) NULL,
    `payerPartnerId` VARCHAR(191) COLLATE utf8mb4_bin NULL,
    `temporaryPayer` VARCHAR(191) NULL,
    `payerContact` VARCHAR(191) NULL,
    `vehiclePlate` VARCHAR(191) NOT NULL,
    `creatorId` VARCHAR(191) NOT NULL,
    `requestKey` VARCHAR(191) NOT NULL,
    `requestHash` CHAR(64) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `plannedPickupAt` DATETIME(3) NULL,
    `plannedReturnAt` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `HandoffServiceOrder_platformOrderId_key`(`platformOrderId`),
    INDEX `HandoffServiceOrder_payerPartnerId_createdAt_idx`(`payerPartnerId`, `createdAt`),
    INDEX `HandoffServiceOrder_externalOrderNo_idx`(`externalOrderNo`),
    UNIQUE INDEX `HandoffServiceOrder_creatorId_requestKey_key`(`creatorId`, `requestKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `HandoffServiceLine` (
    `id` VARCHAR(191) NOT NULL,
    `serviceOrderId` VARCHAR(191) NOT NULL,
    `projectCode` VARCHAR(64) NOT NULL,
    `projectVersion` INTEGER NOT NULL,
    `storeId` VARCHAR(191) COLLATE utf8mb4_bin NOT NULL,
    `occurrence` INTEGER NOT NULL DEFAULT 1,
    `dueAt` DATETIME(3) NULL,
    `status` VARCHAR(32) NOT NULL DEFAULT 'scheduled',
    `version` INTEGER NOT NULL DEFAULT 1,
    `completedAt` DATETIME(3) NULL,
    `executorId` VARCHAR(191) NULL,

    INDEX `HandoffServiceLine_storeId_status_dueAt_idx`(`storeId`, `status`, `dueAt`),
    UNIQUE INDEX `HandoffServiceLine_serviceOrderId_projectCode_occurrence_key`(`serviceOrderId`, `projectCode`, `occurrence`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `HandoffServiceOrder` ADD CONSTRAINT `HandoffServiceOrder_platformOrderId_fkey` FOREIGN KEY (`platformOrderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HandoffServiceOrder` ADD CONSTRAINT `HandoffServiceOrder_payerPartnerId_fkey` FOREIGN KEY (`payerPartnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HandoffServiceLine` ADD CONSTRAINT `HandoffServiceLine_serviceOrderId_fkey` FOREIGN KEY (`serviceOrderId`) REFERENCES `HandoffServiceOrder`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HandoffServiceLine` ADD CONSTRAINT `HandoffServiceLine_projectCode_projectVersion_fkey` FOREIGN KEY (`projectCode`, `projectVersion`) REFERENCES `HandoffProjectRevision`(`projectCode`, `version`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HandoffServiceLine` ADD CONSTRAINT `HandoffServiceLine_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
