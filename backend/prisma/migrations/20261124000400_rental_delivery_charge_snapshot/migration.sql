ALTER TABLE `RentalAdditionalCharge`
    ADD COLUMN `feeSnapshot` JSON NULL,
    ADD COLUMN `expiresAt` DATETIME(3) NULL;
