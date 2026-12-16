ALTER TABLE `Order` ADD COLUMN `specialOfferAttemptId` VARCHAR(64) NULL,
  ADD UNIQUE INDEX `Order_accountId_specialOfferAttemptId_key` (`accountId`, `specialOfferAttemptId`);
