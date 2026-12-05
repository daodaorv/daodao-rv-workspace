ALTER TABLE `InviteRewardRule` ADD COLUMN `rewardMode` VARCHAR(191) NOT NULL DEFAULT 'fixed', ADD COLUMN `orderRateBps` INT NULL;
