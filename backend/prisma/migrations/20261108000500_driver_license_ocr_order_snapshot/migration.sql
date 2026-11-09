CREATE TABLE `DriverLicenseOcrSession` (
  `id` VARCHAR(191) NOT NULL,
  `accountId` VARCHAR(191) NOT NULL,
  `frontAssetId` VARCHAR(191) NOT NULL,
  `backAssetId` VARCHAR(191) NOT NULL,
  `licenseNo` LONGTEXT NOT NULL,
  `name` LONGTEXT NOT NULL,
  `carClass` LONGTEXT NOT NULL,
  `validTo` DATETIME(3) NOT NULL,
  `expiresAt` DATETIME(3) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `DriverLicenseOcrSession_accountId_expiresAt_idx` (`accountId`, `expiresAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `DriverLicenseOcrSession_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

ALTER TABLE `Order` ADD COLUMN `driverLicenseSnapshot` JSON NULL;
DROP TABLE IF EXISTS `DriverLicense`;
ALTER TABLE `Contact` DROP COLUMN `driverLicenseNo`, DROP COLUMN `driverLicenseFront`, DROP COLUMN `driverLicenseBack`;
