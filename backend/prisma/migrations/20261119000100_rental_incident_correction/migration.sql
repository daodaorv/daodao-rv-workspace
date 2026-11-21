CREATE TABLE `RentalIncidentCorrection` (
    `id` VARCHAR(191) NOT NULL,
    `resolutionId` VARCHAR(191) NOT NULL,
    `amount` INTEGER NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `operatorId` VARCHAR(191) NOT NULL,
    `idempotencyKey` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    UNIQUE INDEX `incident_correction_request_key` (`resolutionId`, `idempotencyKey`),
    CONSTRAINT `RentalIncidentCorrection_resolutionId_fkey` FOREIGN KEY (`resolutionId`) REFERENCES `OrderIncidentResolutionLedger` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `RentalIncidentCorrection_amount_positive` CHECK (`amount` > 0)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

CREATE TABLE `RentalIncidentCorrectionLine` (
    `id` VARCHAR(191) NOT NULL,
    `correctionId` VARCHAR(191) NOT NULL,
    `sourceType` VARCHAR(191) NOT NULL,
    `sourceId` VARCHAR(191) NOT NULL,
    `method` VARCHAR(191) NOT NULL,
    `amount` INTEGER NOT NULL,
    `refundId` VARCHAR(191) NULL,
    `walletTransactionId` VARCHAR(191) NULL,
    PRIMARY KEY (`id`),
    UNIQUE INDEX `incident_correction_source_key` (`correctionId`, `sourceType`, `sourceId`),
    UNIQUE INDEX `RentalIncidentCorrectionLine_refundId_key` (`refundId`),
    CONSTRAINT `RentalIncidentCorrectionLine_correctionId_fkey` FOREIGN KEY (`correctionId`) REFERENCES `RentalIncidentCorrection` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `RentalIncidentCorrectionLine_refundId_fkey` FOREIGN KEY (`refundId`) REFERENCES `BusinessOnlineRefund` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `RentalIncidentCorrectionLine_amount_positive` CHECK (`amount` > 0),
    CONSTRAINT `RentalIncidentCorrectionLine_method_valid` CHECK (
        (`method` = 'wallet' AND `walletTransactionId` IS NOT NULL)
        OR (`method` IN ('wechat', 'alipay') AND `walletTransactionId` IS NULL)
    )
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
