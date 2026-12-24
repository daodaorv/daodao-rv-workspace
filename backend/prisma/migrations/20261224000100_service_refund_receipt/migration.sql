-- CreateTable
CREATE TABLE `ServiceRefundReceipt` (
    `id` VARCHAR(191) NOT NULL,
    `workOrderId` VARCHAR(191) NOT NULL,
    `refundId` VARCHAR(120) NOT NULL,
    `refundCents` INTEGER NOT NULL,
    `bankReference` VARCHAR(120) COLLATE utf8mb4_unicode_ci NOT NULL,
    `assetId` VARCHAR(191) NOT NULL,
    `digest` CHAR(64) NOT NULL,
    `recordedById` VARCHAR(191) NOT NULL,
    `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `verifiedById` VARCHAR(191) NULL,
    `verifiedAt` DATETIME(3) NULL,
    `pendingRecoveryCents` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `ServiceRefundReceipt_bankReference_key`(`bankReference`),
    UNIQUE INDEX `ServiceRefundReceipt_assetId_key`(`assetId`),
    UNIQUE INDEX `ServiceRefundReceipt_digest_key`(`digest`),
    UNIQUE INDEX `ServiceRefundReceipt_workOrderId_refundId_key`(`workOrderId`, `refundId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- AddForeignKey
ALTER TABLE `ServiceRefundReceipt` ADD CONSTRAINT `ServiceRefundReceipt_workOrderId_fkey` FOREIGN KEY (`workOrderId`) REFERENCES `ServiceWorkOrder`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceRefundReceipt` ADD CONSTRAINT `ServiceRefundReceipt_assetId_fkey` FOREIGN KEY (`assetId`) REFERENCES `FileAsset`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
