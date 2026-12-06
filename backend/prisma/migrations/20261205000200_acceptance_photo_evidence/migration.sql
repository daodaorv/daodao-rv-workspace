CREATE TABLE `AcceptancePhotoEvidence` (
    `assetId` VARCHAR(191) NOT NULL,
    `source` VARCHAR(191) NOT NULL,
    `capturedAt` DATETIME(3) NULL,
    `receivedAt` DATETIME(3) NOT NULL,
    `latitude` DOUBLE NULL,
    `longitude` DOUBLE NULL,
    `accuracy` DOUBLE NULL,
    `locationAt` DATETIME(3) NULL,
    `place` VARCHAR(191) NULL,
    `label` VARCHAR(191) NOT NULL,
    `vehicleLabel` VARCHAR(191) NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `requestKey` VARCHAR(191) NULL,
    PRIMARY KEY (`assetId`),
    UNIQUE INDEX `AcceptancePhotoEvidence_requestKey_key`(`requestKey`),
    CONSTRAINT `AcceptancePhotoEvidence_assetId_fkey` FOREIGN KEY (`assetId`) REFERENCES `FileAsset`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
