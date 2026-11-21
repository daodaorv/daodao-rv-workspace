CREATE TABLE `WalletRechargeCampaign` (
  `id` VARCHAR(191) NOT NULL,
  `name` LONGTEXT NOT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
  `thresholdAmount` INT NOT NULL,
  `rewardType` VARCHAR(191) NOT NULL,
  `rewardAmount` INT NOT NULL,
  `rewardCap` INT NULL,
  `startsAt` DATETIME(3) NOT NULL,
  `endsAt` DATETIME(3) NULL,
  `allowStacking` BOOLEAN NOT NULL DEFAULT false,
  `consumptionPolicy` VARCHAR(191) NOT NULL DEFAULT 'principal_first',
  `refundPolicy` VARCHAR(191) NOT NULL DEFAULT 'principal_only_bonus_reclaim',
  `createdById` LONGTEXT NULL,
  `approvedById` LONGTEXT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  INDEX `WalletRechargeCampaign_status_startsAt_endsAt_idx` (`status`, `startsAt`, `endsAt`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

CREATE TABLE `WalletRechargeCampaignClaim` (
  `id` VARCHAR(191) NOT NULL,
  `campaignId` VARCHAR(191) NOT NULL,
  `accountId` VARCHAR(191) NOT NULL,
  `paymentId` VARCHAR(191) NULL,
  `principalAmount` INT NOT NULL,
  `bonusAmount` INT NOT NULL,
  `campaignSnapshot` JSON NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `WalletRechargeCampaignClaim_paymentId_key` (`paymentId`),
  INDEX `WalletRechargeCampaignClaim_accountId_createdAt_idx` (`accountId`, `createdAt`),
  CONSTRAINT `WalletRechargeCampaignClaim_campaignId_fkey` FOREIGN KEY (`campaignId`) REFERENCES `WalletRechargeCampaign` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `WalletRechargeCampaignClaim_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `WalletRechargeCampaignClaim_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `BusinessOnlinePayment` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

CREATE TABLE `WalletFundingLot` (
  `id` VARCHAR(191) NOT NULL,
  `accountId` VARCHAR(191) NOT NULL,
  `fundingType` VARCHAR(191) NOT NULL,
  `sourceType` VARCHAR(191) NOT NULL,
  `sourceId` LONGTEXT NOT NULL,
  `originalAmount` INT NOT NULL,
  `remainingAmount` INT NOT NULL,
  `consumedAmount` INT NOT NULL DEFAULT 0,
  `refundableAmount` INT NOT NULL DEFAULT 0,
  `withdrawableAmount` INT NOT NULL DEFAULT 0,
  `status` VARCHAR(191) NOT NULL DEFAULT 'active',
  `campaignClaimId` VARCHAR(191) NULL,
  `metadata` JSON NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  INDEX `WalletFundingLot_accountId_fundingType_status_createdAt_idx` (`accountId`, `fundingType`, `status`, `createdAt`),
  INDEX `WalletFundingLot_sourceType_sourceId_idx` (`sourceType`, `sourceId`(191)),
  CONSTRAINT `WalletFundingLot_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `WalletFundingLot_campaignClaimId_fkey` FOREIGN KEY (`campaignClaimId`) REFERENCES `WalletRechargeCampaignClaim` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

CREATE TABLE `WalletFundingMovement` (
  `id` VARCHAR(191) NOT NULL,
  `accountId` VARCHAR(191) NOT NULL,
  `lotId` VARCHAR(191) NOT NULL,
  `movementType` VARCHAR(191) NOT NULL,
  `amount` INT NOT NULL,
  `relatedType` LONGTEXT NULL,
  `relatedId` LONGTEXT NULL,
  `description` LONGTEXT NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `WalletFundingMovement_accountId_createdAt_idx` (`accountId`, `createdAt`),
  INDEX `WalletFundingMovement_lotId_movementType_createdAt_idx` (`lotId`, `movementType`, `createdAt`),
  INDEX `WalletFundingMovement_relatedType_relatedId_idx` (`relatedType`(191), `relatedId`(191)),
  CONSTRAINT `WalletFundingMovement_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `WalletFundingMovement_lotId_fkey` FOREIGN KEY (`lotId`) REFERENCES `WalletFundingLot` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
