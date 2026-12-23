CREATE TABLE `AgreementConsent` (
    `accountId` VARCHAR(191) NOT NULL,
    `businessType` VARCHAR(32) NOT NULL,
    `version` INTEGER NOT NULL,
    `action` VARCHAR(16) NOT NULL,
    `confirmedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `source` VARCHAR(16) NOT NULL,
    PRIMARY KEY (`accountId`, `businessType`, `version`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
