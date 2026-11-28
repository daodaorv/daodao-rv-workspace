ALTER TABLE `TourBookingRefund`
  ADD COLUMN `requestKey` VARCHAR(191) NULL,
  ADD COLUMN `channelRefundNo` VARCHAR(191) NULL,
  ADD COLUMN `settledAt` DATETIME(3) NULL,
  ADD UNIQUE INDEX `TourBookingRefund_bookingId_requestKey_key` (`bookingId`, `requestKey`);

-- The former approval route marked success without settling a wallet or channel refund.
UPDATE `TourBookingRefund` SET `status` = 'legacy_review' WHERE `status` = 'succeeded' AND `settledAt` IS NULL;
