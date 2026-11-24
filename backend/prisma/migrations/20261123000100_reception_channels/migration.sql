-- AlterTable
ALTER TABLE `Conversation` ADD COLUMN `businessContext` JSON NULL,
    ADD COLUMN `channelAccountId` VARCHAR(191) NULL,
    ADD COLUMN `customerReadAt` DATETIME(3) NULL,
    ADD COLUMN `replyMode` VARCHAR(191) NOT NULL DEFAULT 'internal',
    ADD COLUMN `source` VARCHAR(191) NOT NULL DEFAULT 'unknown';

-- CreateTable
CREATE TABLE `ReceptionChannelAccount` (
    `id` VARCHAR(191) NOT NULL,
    `channel` VARCHAR(20) NOT NULL,
    `appId` VARCHAR(100) NOT NULL,
    `environment` VARCHAR(20) NOT NULL,
    `displayName` VARCHAR(100) NOT NULL,
    `mode` VARCHAR(20) NOT NULL,
    `entryLabel` VARCHAR(191) NOT NULL DEFAULT '联系客服',
    `hotline` VARCHAR(191) NOT NULL DEFAULT '',
    `serviceHours` VARCHAR(191) NOT NULL DEFAULT '',
    `unavailableText` VARCHAR(191) NOT NULL DEFAULT '在线客服暂不可用',
    `platformProduct` VARCHAR(191) NOT NULL DEFAULT '',
    `platformAccount` VARCHAR(191) NOT NULL DEFAULT '',
    `reuseAppSecret` BOOLEAN NOT NULL DEFAULT false,
    `encryptedAppSecret` TEXT NULL,
    `encryptedToken` TEXT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `version` INTEGER NOT NULL DEFAULT 1,
    `verifiedAt` DATETIME(3) NULL,
    `callbackVerifiedAt` DATETIME(3) NULL,
    `lastInboundAt` DATETIME(3) NULL,
    `lastOutboundAt` DATETIME(3) NULL,
    `deliveredAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ReceptionChannelAccount_channel_appId_environment_key`(`channel`, `appId`, `environment`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- AddForeignKey
ALTER TABLE `Conversation` ADD CONSTRAINT `Conversation_channelAccountId_fkey` FOREIGN KEY (`channelAccountId`) REFERENCES `ReceptionChannelAccount`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

UPDATE Conversation c JOIN CustomerIdentity i ON i.id=c.customerIdentityId
SET c.source=i.channel WHERE i.channel IN ('wechat_demo','alipay_demo','demo','mock','manual');
UPDATE Conversation c JOIN CustomerIdentity i ON i.id=c.customerIdentityId
SET c.source='wechat', c.replyMode='legacy_wechat'
WHERE i.channel='wechat' AND EXISTS (SELECT 1 FROM ConversationMessage m WHERE m.conversationId=c.id AND m.externalMessageId LIKE 'wechat:%');
UPDATE Conversation c JOIN Inquiry i ON i.conversationId=c.id JOIN SalesLead l ON l.inquiryId=i.id
SET c.source='mall',c.replyMode='internal',c.businessContext=JSON_OBJECT('source','mall','listingId',l.listingId);
