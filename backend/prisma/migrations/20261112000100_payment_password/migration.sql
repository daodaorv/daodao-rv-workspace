ALTER TABLE `Account`
  ADD COLUMN `paymentPasswordHash` LONGTEXT NULL,
  ADD COLUMN `paymentPasswordFailedAttempts` INT NOT NULL DEFAULT 0,
  ADD COLUMN `paymentPasswordLockedUntil` DATETIME(3) NULL;
