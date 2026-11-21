CREATE TABLE `RentalAdditionalCharge` (
    `id` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `amount` INTEGER NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending_confirmation',
    `createdById` VARCHAR(191) NOT NULL,
    `confirmedAt` DATETIME(3) NULL,
    `confirmedById` VARCHAR(191) NULL,
    `paidAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    INDEX `RentalAdditionalCharge_orderId_status_createdAt_idx` (`orderId`, `status`, `createdAt`),
    CONSTRAINT `RentalAdditionalCharge_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `RentalAdditionalCharge_amount_positive` CHECK (`amount` > 0),
    CONSTRAINT `RentalAdditionalCharge_status_valid` CHECK (`status` IN ('pending_confirmation', 'pending_payment', 'paid'))
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
