CREATE TABLE `MallSellImageReceipt` (
    `applicationId` VARCHAR(191) NOT NULL,
    `idempotencyKey` VARCHAR(100) NOT NULL,
    `assetId` VARCHAR(191) NOT NULL,
    `digest` CHAR(64) NOT NULL,
    PRIMARY KEY (`applicationId`, `idempotencyKey`),
    UNIQUE INDEX `MallSellImageReceipt_assetId_key` (`assetId`),
    CONSTRAINT `MallSellImageReceipt_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `VehicleSaleApplication` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `MallSellImageReceipt_assetId_fkey` FOREIGN KEY (`assetId`) REFERENCES `FileAsset` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
