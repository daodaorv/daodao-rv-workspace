ALTER TABLE `CommissionPlan` ADD COLUMN `refundWindowDays` INTEGER NOT NULL DEFAULT 0;
ALTER TABLE `Order` ADD COLUMN `commissionRefundWindowEndsAt` DATETIME(3) NULL;
