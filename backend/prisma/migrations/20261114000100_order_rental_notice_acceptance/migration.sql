ALTER TABLE `Order`
  ADD COLUMN `rentalNoticeVersion` VARCHAR(40) NULL,
  ADD COLUMN `rentalNoticeAcceptedAt` DATETIME(3) NULL,
  ADD COLUMN `rentalNoticeAcceptedById` LONGTEXT NULL;
