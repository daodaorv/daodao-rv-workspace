ALTER TABLE `OrderIncidentResolutionLedger`
  ADD COLUMN `agreementSignedAt` DATETIME(3) NULL,
  ADD COLUMN `agreementSignedById` VARCHAR(191) NULL,
  ADD COLUMN `agreementAssetIds` JSON NOT NULL DEFAULT (JSON_ARRAY()),
  ADD INDEX `OrderIncidentResolutionLedger_agreementSignedById_idx` (`agreementSignedById`),
  ADD CONSTRAINT `OrderIncidentResolutionLedger_agreementSignedById_fkey`
    FOREIGN KEY (`agreementSignedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;ALTER TABLE `OrderIncidentResolutionLedger` ADD COLUMN `agreementDueAt` DATETIME(3) NULL;