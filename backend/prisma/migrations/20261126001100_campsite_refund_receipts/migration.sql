ALTER TABLE `CampsiteBookingRefund`
  ADD COLUMN `requestKey` VARCHAR(191) NULL,
  ADD COLUMN `channelRefundNo` VARCHAR(191) NULL,
  ADD COLUMN `settledAt` DATETIME(3) NULL,
  ADD UNIQUE INDEX `CampsiteBookingRefund_bookingId_requestKey_key` (`bookingId`, `requestKey`);

-- Earlier approvals did not record the return of funds. Keep them reserved for reconciliation.
UPDATE `CampsiteBookingRefund` SET `status` = 'legacy_review' WHERE `status` = 'succeeded' AND `settledAt` IS NULL;
