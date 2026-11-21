DROP TABLE `VehicleRentalPriceRule`;

CREATE TABLE `VehicleRentalPriceRule` (
  `id` VARCHAR(191) NOT NULL,
  `name` LONGTEXT NOT NULL,
  `kind` VARCHAR(191) NOT NULL,
  `factorBasisPoints` INTEGER NULL,
  `amountCents` INTEGER NULL,
  `version` INTEGER NOT NULL DEFAULT 1,
  `startDate` VARCHAR(191) NULL,
  `endDate` VARCHAR(191) NULL,
  `cityId` VARCHAR(191) NULL,
  `brandModelProfileId` VARCHAR(191) NULL,
  `vehicleId` VARCHAR(191) NULL,
  `active` BOOLEAN NOT NULL DEFAULT TRUE,
  `reason` LONGTEXT NOT NULL,
  `createdById` LONGTEXT NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  INDEX `VehicleRentalPriceRule_kind_active_startDate_endDate_idx` (`kind`, `active`, `startDate`, `endDate`),
  INDEX `VehicleRentalPriceRule_cityId_brandModelProfileId_vehicleId_idx` (`cityId`, `brandModelProfileId`, `vehicleId`, `active`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `RentalCalendarMarker` (
  `id` VARCHAR(191) NOT NULL,
  `date` VARCHAR(191) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `note` LONGTEXT NULL,
  `createdById` LONGTEXT NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  INDEX `RentalCalendarMarker_date_idx` (`date`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `RentalPricingPublication` (
  `id` VARCHAR(191) NOT NULL,
  `version` INTEGER NOT NULL DEFAULT 0,
  `rules` JSON NOT NULL,
  `publishedAt` DATETIME(3) NULL,
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
