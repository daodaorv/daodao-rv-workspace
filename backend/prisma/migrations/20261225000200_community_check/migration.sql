ALTER TABLE `CommunityPost` ALTER COLUMN `status` SET DEFAULT 'PENDING',
 ADD COLUMN `checkVersion` INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN `checkStatus` VARCHAR(191) NOT NULL DEFAULT 'LEGACY';
ALTER TABLE `CommunityComment` ALTER COLUMN `status` SET DEFAULT 'PENDING',
 ADD COLUMN `checkVersion` INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN `checkStatus` VARCHAR(191) NOT NULL DEFAULT 'LEGACY';
CREATE TABLE `CommunityCheck` (
 `id` VARCHAR(191) NOT NULL, `postId` VARCHAR(191) NOT NULL, `commentId` VARCHAR(191) NULL,
 `version` INTEGER NOT NULL, `appId` VARCHAR(191) NOT NULL, `channelId` VARCHAR(191) NOT NULL,
 `channelVersion` INTEGER NOT NULL, `identityId` VARCHAR(191) NOT NULL, `assetId` VARCHAR(191) NULL,
 `traceId` VARCHAR(191) NULL, `state` VARCHAR(191) NOT NULL DEFAULT 'QUEUED',
 `expiresAt` DATETIME(3) NOT NULL, `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updatedAt` DATETIME(3) NOT NULL,
 UNIQUE INDEX `CommunityCheck_traceId_key` (`traceId`), INDEX `CommunityCheck_state_expiresAt_idx` (`state`,`expiresAt`),
 INDEX `CommunityCheck_postId_commentId_version_idx` (`postId`,`commentId`,`version`), PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
