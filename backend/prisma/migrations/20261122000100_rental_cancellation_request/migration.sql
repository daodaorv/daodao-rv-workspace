ALTER TABLE `Order`
  ADD COLUMN `cancellationRequestStatus` VARCHAR(20) NULL,
  ADD COLUMN `cancellationRequestedAt` DATETIME(3) NULL,
  ADD COLUMN `cancellationRequestReason` VARCHAR(300) NULL,
  ADD COLUMN `cancellationReviewedAt` DATETIME(3) NULL,
  ADD COLUMN `cancellationReviewedById` VARCHAR(191) NULL,
  ADD COLUMN `cancellationReviewReason` VARCHAR(300) NULL;
