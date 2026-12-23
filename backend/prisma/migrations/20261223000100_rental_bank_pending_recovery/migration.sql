ALTER TABLE `CommissionAdjustment`
    ADD COLUMN `pendingRecoveryCents` INTEGER NULL,
    ADD COLUMN `recoveryBatchId` VARCHAR(191) NULL,
    ADD COLUMN `recoveryRefundNo` VARCHAR(191) NULL,
    ADD INDEX `CommissionAdjustment_recoveryBatchId_idx` (`recoveryBatchId`),
    ADD CONSTRAINT `CommissionAdjustment_recoveryBatchId_fkey` FOREIGN KEY (`recoveryBatchId`)
        REFERENCES `CommissionSettlementBatch` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT `CommissionAdjustment_pending_recovery_check` CHECK (
        (`pendingRecoveryCents` IS NULL AND `recoveryBatchId` IS NULL AND `recoveryRefundNo` IS NULL)
        OR (`pendingRecoveryCents` IS NOT NULL AND `pendingRecoveryCents` > 0 AND `pendingRecoveryCents` = `amountCents`
            AND `recoveryBatchId` IS NOT NULL AND `recoveryRefundNo` IS NOT NULL AND `sourceReference` IS NOT NULL)
    );
