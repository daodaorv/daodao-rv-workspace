CREATE TABLE `HostingOrderCompletionSnapshot` (
    `orderId` VARCHAR(191) NOT NULL,
    `capturedAt` DATETIME(3) NOT NULL,
    `vehicleId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL,
    `bindingId` VARCHAR(191) NULL,
    `ownerAccountId` VARCHAR(191) NULL,
    `revenueSharePercent` INTEGER NULL,
    `contractNo` LONGTEXT NULL,
    `contractUpdatedAt` DATETIME(3) NULL,
    PRIMARY KEY (`orderId`),
    CONSTRAINT `HostingOrderCompletionSnapshot_orderId_fkey`
       FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- The rental completion transactions write the snapshot. Legacy orders are not backfilled.
