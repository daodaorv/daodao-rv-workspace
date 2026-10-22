-- CreateTable
CREATE TABLE `Account` (
    `id` VARCHAR(191) NOT NULL,
    `phone` VARCHAR(191) NOT NULL,
    `passwordHash` LONGTEXT NOT NULL,
    `nickname` LONGTEXT NOT NULL,
    `avatarAssetId` VARCHAR(191) NULL,
    `gender` INTEGER NULL,
    `userType` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `roles` JSON NOT NULL,
    `adminStoreId` VARCHAR(191) NULL,
    `adminOrganizationId` VARCHAR(191) NULL,
    `balance` INTEGER NOT NULL DEFAULT 0,
    `riskLevel` VARCHAR(191) NOT NULL DEFAULT 'normal',
    `riskTags` JSON NOT NULL,
    `riskRemark` LONGTEXT NULL,
    `riskUpdatedAt` DATETIME(3) NULL,
    `riskUpdatedById` LONGTEXT NULL,
    `memberTagName` LONGTEXT NULL,
    `memberStartedAt` DATETIME(3) NULL,
    `memberEndsAt` DATETIME(3) NULL,
    `memberAutoRenew` BOOLEAN NOT NULL DEFAULT false,
    `memberPackageId` VARCHAR(191) NULL,
    `inviteCode` VARCHAR(191) NULL,
    `referredById` VARCHAR(191) NULL,
    `referredAt` DATETIME(3) NULL,
    `inviteRelationStatus` VARCHAR(191) NOT NULL DEFAULT 'active',
    `inviteRelationRemark` LONGTEXT NULL,
    `inviteRelationUpdatedAt` DATETIME(3) NULL,
    `inviteRelationUpdatedById` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Account_phone_key`(`phone`),
    UNIQUE INDEX `Account_avatarAssetId_key`(`avatarAssetId`),
    UNIQUE INDEX `Account_inviteCode_key`(`inviteCode`),
    INDEX `Account_referredById_createdAt_idx`(`referredById`, `createdAt`),
    INDEX `Account_referredById_inviteRelationStatus_createdAt_idx`(`referredById`, `inviteRelationStatus`, `createdAt`),
    INDEX `Account_inviteRelationStatus_inviteRelationUpdatedAt_idx`(`inviteRelationStatus`, `inviteRelationUpdatedAt`),
    INDEX `Account_riskLevel_riskUpdatedAt_idx`(`riskLevel`, `riskUpdatedAt`),
    INDEX `Account_adminStoreId_idx`(`adminStoreId`),
    INDEX `Account_adminOrganizationId_idx`(`adminOrganizationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `AdminRolePermission` (
    `roleCode` VARCHAR(191) NOT NULL,
    `roleName` LONGTEXT NOT NULL,
    `roleType` VARCHAR(191) NOT NULL DEFAULT 'admin',
    `permissions` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`roleCode`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `AdminAuditLog` (
    `id` VARCHAR(191) NOT NULL,
    `module` VARCHAR(191) NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `actorId` VARCHAR(191) NULL,
    `actorPhone` LONGTEXT NULL,
    `actorName` LONGTEXT NULL,
    `targetType` VARCHAR(191) NOT NULL,
    `targetId` VARCHAR(191) NULL,
    `reason` LONGTEXT NULL,
    `before` JSON NULL,
    `after` JSON NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AdminAuditLog_module_action_createdAt_idx`(`module`, `action`, `createdAt`),
    INDEX `AdminAuditLog_actorId_createdAt_idx`(`actorId`, `createdAt`),
    INDEX `AdminAuditLog_targetType_targetId_createdAt_idx`(`targetType`, `targetId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CustomerIdentity` (
    `id` VARCHAR(191) NOT NULL,
    `channel` VARCHAR(191) NOT NULL,
    `externalId` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NULL,
    `displayName` LONGTEXT NULL,
    `phone` VARCHAR(191) NULL,
    `metadata` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CustomerIdentity_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `CustomerIdentity_phone_createdAt_idx`(`phone`, `createdAt`),
    UNIQUE INDEX `CustomerIdentity_channel_externalId_key`(`channel`, `externalId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Conversation` (
    `id` VARCHAR(191) NOT NULL,
    `customerIdentityId` VARCHAR(191) NOT NULL,
    `linkedOrderId` VARCHAR(191) NULL,
    `subject` LONGTEXT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'open',
    `lastMessageAt` DATETIME(3) NULL,
    `closedAt` DATETIME(3) NULL,
    `closedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Conversation_status_lastMessageAt_createdAt_idx`(`status`, `lastMessageAt`, `createdAt`),
    INDEX `Conversation_customerIdentityId_createdAt_idx`(`customerIdentityId`, `createdAt`),
    INDEX `Conversation_linkedOrderId_createdAt_idx`(`linkedOrderId`, `createdAt`),
    INDEX `Conversation_closedById_closedAt_idx`(`closedById`, `closedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ConversationMessage` (
    `id` VARCHAR(191) NOT NULL,
    `conversationId` VARCHAR(191) NOT NULL,
    `direction` LONGTEXT NOT NULL,
    `authorType` LONGTEXT NOT NULL,
    `authorAccountId` VARCHAR(191) NULL,
    `content` LONGTEXT NOT NULL,
    `externalMessageId` VARCHAR(191) NULL,
    `sendStatus` LONGTEXT NULL,
    `metadata` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `ConversationMessage_externalMessageId_key`(`externalMessageId`),
    INDEX `ConversationMessage_conversationId_createdAt_idx`(`conversationId`, `createdAt`),
    INDEX `ConversationMessage_authorAccountId_createdAt_idx`(`authorAccountId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Inquiry` (
    `id` VARCHAR(191) NOT NULL,
    `conversationId` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL DEFAULT 'general',
    `status` VARCHAR(191) NOT NULL DEFAULT 'collecting',
    `summary` LONGTEXT NULL,
    `details` JSON NOT NULL,
    `updatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Inquiry_conversationId_key`(`conversationId`),
    INDEX `Inquiry_status_updatedAt_idx`(`status`, `updatedAt`),
    INDEX `Inquiry_updatedById_updatedAt_idx`(`updatedById`, `updatedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SystemConfig` (
    `category` VARCHAR(191) NOT NULL,
    `value` JSON NOT NULL,
    `updatedById` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `SystemConfig_updatedAt_idx`(`updatedAt`),
    PRIMARY KEY (`category`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `FinancialPostingLedger` (
    `id` VARCHAR(191) NOT NULL,
    `postingNo` VARCHAR(191) NOT NULL,
    `postingType` VARCHAR(191) NOT NULL,
    `direction` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'posted',
    `amount` INTEGER NOT NULL,
    `accountId` VARCHAR(191) NULL,
    `orderId` LONGTEXT NULL,
    `orderNo` VARCHAR(191) NULL,
    `relatedType` VARCHAR(191) NOT NULL,
    `relatedId` VARCHAR(191) NOT NULL,
    `channel` VARCHAR(191) NULL,
    `channelTransactionNo` VARCHAR(191) NULL,
    `idempotencyKey` VARCHAR(191) NOT NULL,
    `debitAccountCode` LONGTEXT NULL,
    `debitAccountName` LONGTEXT NULL,
    `creditAccountCode` LONGTEXT NULL,
    `creditAccountName` LONGTEXT NULL,
    `description` LONGTEXT NOT NULL,
    `callbackPayload` JSON NULL,
    `metadata` JSON NULL,
    `postedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `FinancialPostingLedger_postingNo_key`(`postingNo`),
    UNIQUE INDEX `FinancialPostingLedger_idempotencyKey_key`(`idempotencyKey`),
    INDEX `FinancialPostingLedger_postingType_status_createdAt_idx`(`postingType`, `status`, `createdAt`),
    INDEX `FinancialPostingLedger_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `FinancialPostingLedger_orderNo_createdAt_idx`(`orderNo`, `createdAt`),
    INDEX `FinancialPostingLedger_relatedType_relatedId_createdAt_idx`(`relatedType`, `relatedId`, `createdAt`),
    INDEX `FinancialPostingLedger_channel_channelTransactionNo_idx`(`channel`, `channelTransactionNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ChannelCallbackJob` (
    `id` VARCHAR(191) NOT NULL,
    `jobNo` VARCHAR(191) NOT NULL,
    `businessType` VARCHAR(191) NOT NULL,
    `channel` VARCHAR(191) NOT NULL,
    `channelTransactionNo` VARCHAR(191) NOT NULL,
    `signatureStatus` LONGTEXT NOT NULL,
    `processingStatus` VARCHAR(191) NOT NULL,
    `retryCount` INTEGER NOT NULL DEFAULT 0,
    `maxRetryCount` INTEGER NOT NULL DEFAULT 3,
    `relatedType` VARCHAR(191) NOT NULL,
    `relatedId` VARCHAR(191) NOT NULL,
    `idempotencyKey` VARCHAR(191) NOT NULL,
    `requestPayload` JSON NOT NULL,
    `responsePayload` JSON NULL,
    `errorMessage` LONGTEXT NULL,
    `nextRetryAt` DATETIME(3) NULL,
    `processedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ChannelCallbackJob_jobNo_key`(`jobNo`),
    UNIQUE INDEX `ChannelCallbackJob_idempotencyKey_key`(`idempotencyKey`),
    INDEX `ChannelCallbackJob_businessType_processingStatus_createdAt_idx`(`businessType`, `processingStatus`, `createdAt`),
    INDEX `ChannelCallbackJob_channel_channelTransactionNo_idx`(`channel`, `channelTransactionNo`),
    INDEX `ChannelCallbackJob_processingStatus_nextRetryAt_idx`(`processingStatus`, `nextRetryAt`),
    INDEX `ChannelCallbackJob_relatedType_relatedId_createdAt_idx`(`relatedType`, `relatedId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ReconciliationFile` (
    `id` VARCHAR(191) NOT NULL,
    `fileNo` VARCHAR(191) NOT NULL,
    `scope` VARCHAR(191) NOT NULL,
    `fileName` LONGTEXT NOT NULL,
    `contentType` LONGTEXT NOT NULL,
    `query` JSON NULL,
    `summary` JSON NULL,
    `rowCount` INTEGER NOT NULL,
    `byteSize` INTEGER NOT NULL,
    `csvText` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ReconciliationFile_fileNo_key`(`fileNo`),
    INDEX `ReconciliationFile_scope_createdAt_idx`(`scope`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ChannelReconciliationBatch` (
    `id` VARCHAR(191) NOT NULL,
    `batchNo` VARCHAR(191) NOT NULL,
    `provider` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending_review',
    `internalFileId` VARCHAR(191) NULL,
    `internalFileName` LONGTEXT NULL,
    `channelStatementFileName` LONGTEXT NOT NULL,
    `summary` JSON NOT NULL,
    `createdById` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ChannelReconciliationBatch_batchNo_key`(`batchNo`),
    INDEX `ChannelReconciliationBatch_provider_createdAt_idx`(`provider`, `createdAt`),
    INDEX `ChannelReconciliationBatch_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `ChannelReconciliationBatch_internalFileId_idx`(`internalFileId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ChannelReconciliationDifference` (
    `id` VARCHAR(191) NOT NULL,
    `batchId` VARCHAR(191) NOT NULL,
    `differenceType` VARCHAR(191) NOT NULL,
    `transactionId` VARCHAR(191) NOT NULL,
    `internalAmount` INTEGER NULL,
    `channelAmount` INTEGER NULL,
    `internalStatus` LONGTEXT NULL,
    `channelStatus` LONGTEXT NULL,
    `channelRowCount` INTEGER NULL,
    `reviewAction` LONGTEXT NOT NULL,
    `reviewRemark` LONGTEXT NULL,
    `reviewedById` VARCHAR(191) NULL,
    `reviewedAt` DATETIME(3) NULL,
    `adjustmentPostingId` VARCHAR(191) NULL,
    `adjustmentPostingNo` LONGTEXT NULL,
    `adjustmentRemark` LONGTEXT NULL,
    `adjustedById` VARCHAR(191) NULL,
    `adjustedAt` DATETIME(3) NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending_review',
    `metadata` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ChannelReconciliationDifference_batchId_differenceType_idx`(`batchId`, `differenceType`),
    INDEX `ChannelReconciliationDifference_transactionId_idx`(`transactionId`),
    INDEX `ChannelReconciliationDifference_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `ChannelReconciliationDifference_reviewedById_reviewedAt_idx`(`reviewedById`, `reviewedAt`),
    INDEX `ChannelReconciliationDifference_adjustmentPostingId_idx`(`adjustmentPostingId`),
    INDEX `ChannelReconciliationDifference_adjustedById_adjustedAt_idx`(`adjustedById`, `adjustedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `MembershipBenefit` (
    `id` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `description` LONGTEXT NOT NULL,
    `icon` LONGTEXT NOT NULL,
    `type` LONGTEXT NOT NULL,
    `value` LONGTEXT NULL,
    `grantQuantity` INTEGER NOT NULL DEFAULT 1,
    `validityDays` INTEGER NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `MembershipPackage` (
    `id` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `price` INTEGER NOT NULL,
    `originalPrice` INTEGER NOT NULL,
    `durationMonths` INTEGER NOT NULL,
    `autoRenewEnabled` BOOLEAN NOT NULL DEFAULT true,
    `autoRenewDescription` VARCHAR(191) NOT NULL DEFAULT '',
    `isRecommended` BOOLEAN NOT NULL DEFAULT false,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `MembershipPackageBenefit` (
    `packageId` VARCHAR(191) NOT NULL,
    `benefitId` VARCHAR(191) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,

    INDEX `MembershipPackageBenefit_benefitId_idx`(`benefitId`),
    INDEX `MembershipPackageBenefit_packageId_sort_idx`(`packageId`, `sort`),
    PRIMARY KEY (`packageId`, `benefitId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `MembershipEntitlement` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `benefitId` VARCHAR(191) NOT NULL,
    `packageId` VARCHAR(191) NULL,
    `sourceType` VARCHAR(191) NOT NULL,
    `sourceId` VARCHAR(191) NULL,
    `reason` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `totalQuantity` INTEGER NOT NULL DEFAULT 1,
    `remainingQuantity` INTEGER NOT NULL DEFAULT 0,
    `usedQuantity` INTEGER NOT NULL DEFAULT 0,
    `validFrom` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expiresAt` DATETIME(3) NULL,
    `issuedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `MembershipEntitlement_accountId_status_expiresAt_idx`(`accountId`, `status`, `expiresAt`),
    INDEX `MembershipEntitlement_benefitId_status_idx`(`benefitId`, `status`),
    INDEX `MembershipEntitlement_packageId_issuedAt_idx`(`packageId`, `issuedAt`),
    INDEX `MembershipEntitlement_sourceType_sourceId_idx`(`sourceType`, `sourceId`),
    UNIQUE INDEX `MembershipEntitlement_sourceType_sourceId_key`(`sourceType`, `sourceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `MembershipEntitlementEvent` (
    `id` VARCHAR(191) NOT NULL,
    `entitlementId` VARCHAR(191) NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `quantity` INTEGER NULL,
    `beforeRemaining` INTEGER NULL,
    `afterRemaining` INTEGER NULL,
    `reason` LONGTEXT NOT NULL,
    `operatorId` VARCHAR(191) NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `MembershipEntitlementEvent_entitlementId_createdAt_idx`(`entitlementId`, `createdAt`),
    INDEX `MembershipEntitlementEvent_action_createdAt_idx`(`action`, `createdAt`),
    INDEX `MembershipEntitlementEvent_operatorId_createdAt_idx`(`operatorId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `MembershipOrder` (
    `id` VARCHAR(191) NOT NULL,
    `orderNo` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `packageId` VARCHAR(191) NOT NULL,
    `orderType` VARCHAR(191) NOT NULL,
    `paymentMethod` LONGTEXT NOT NULL,
    `amount` INTEGER NOT NULL,
    `autoRenew` BOOLEAN NOT NULL DEFAULT false,
    `status` VARCHAR(191) NOT NULL DEFAULT 'paid',
    `statusText` VARCHAR(191) NOT NULL DEFAULT '已支付',
    `paidAt` DATETIME(3) NULL,
    `activatedAt` DATETIME(3) NULL,
    `refundedAt` DATETIME(3) NULL,
    `source` VARCHAR(191) NOT NULL DEFAULT 'miniprogram',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `MembershipOrder_orderNo_key`(`orderNo`),
    INDEX `MembershipOrder_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `MembershipOrder_packageId_createdAt_idx`(`packageId`, `createdAt`),
    INDEX `MembershipOrder_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `MembershipOrder_orderType_createdAt_idx`(`orderType`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `MembershipRefund` (
    `id` VARCHAR(191) NOT NULL,
    `refundNo` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `orderNo` LONGTEXT NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `amount` INTEGER NOT NULL,
    `reason` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `statusText` VARCHAR(191) NOT NULL DEFAULT '待审核',
    `reviewRemark` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `MembershipRefund_refundNo_key`(`refundNo`),
    INDEX `MembershipRefund_orderId_createdAt_idx`(`orderId`, `createdAt`),
    INDEX `MembershipRefund_accountId_status_createdAt_idx`(`accountId`, `status`, `createdAt`),
    INDEX `MembershipRefund_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `MembershipGrowthLedger` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `eventType` VARCHAR(191) NOT NULL,
    `sourceType` VARCHAR(191) NOT NULL,
    `sourceId` VARCHAR(191) NULL,
    `points` INTEGER NOT NULL,
    `balanceAfter` INTEGER NOT NULL,
    `reason` LONGTEXT NOT NULL,
    `operatorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `MembershipGrowthLedger_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `MembershipGrowthLedger_eventType_createdAt_idx`(`eventType`, `createdAt`),
    INDEX `MembershipGrowthLedger_sourceType_sourceId_idx`(`sourceType`, `sourceId`),
    INDEX `MembershipGrowthLedger_operatorId_createdAt_idx`(`operatorId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SpecialOfferProduct` (
    `id` VARCHAR(191) NOT NULL,
    `routeKey` VARCHAR(191) NOT NULL,
    `routeFrom` LONGTEXT NOT NULL,
    `routeTo` LONGTEXT NOT NULL,
    `vehicleId` VARCHAR(191) NOT NULL,
    `pickupStoreId` VARCHAR(191) NOT NULL,
    `returnStoreId` VARCHAR(191) NOT NULL,
    `packagePriceCents` INTEGER NOT NULL,
    `originalPriceCents` INTEGER NOT NULL,
    `rentalDays` INTEGER NOT NULL,
    `totalQuota` INTEGER NOT NULL,
    `availableStartDate` LONGTEXT NOT NULL,
    `availableEndDate` LONGTEXT NOT NULL,
    `announcement` LONGTEXT NOT NULL,
    `packageIncludes` JSON NOT NULL,
    `bookingNotices` JSON NOT NULL,
    `cancellationPolicy` JSON NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `SpecialOfferProduct_routeKey_active_sort_idx`(`routeKey`, `active`, `sort`),
    INDEX `SpecialOfferProduct_active_sort_idx`(`active`, `sort`),
    INDEX `SpecialOfferProduct_vehicleId_idx`(`vehicleId`),
    INDEX `SpecialOfferProduct_pickupStoreId_idx`(`pickupStoreId`),
    INDEX `SpecialOfferProduct_returnStoreId_idx`(`returnStoreId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Session` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `refreshTokenHash` VARCHAR(191) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `revokedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Session_refreshTokenHash_key`(`refreshTokenHash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `DriverLicense` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `licenseNo` LONGTEXT NULL,
    `frontImage` LONGTEXT NULL,
    `backImage` LONGTEXT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `DriverLicense_accountId_key`(`accountId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `City` (
    `id` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Campsite` (
    `id` VARCHAR(191) NOT NULL,
    `cityId` VARCHAR(191) NULL,
    `supplierType` VARCHAR(191) NOT NULL DEFAULT 'direct',
    `supplierName` LONGTEXT NULL,
    `supplierContactName` LONGTEXT NULL,
    `supplierContactPhone` LONGTEXT NULL,
    `supplierProductName` LONGTEXT NULL,
    `supplierProductCode` LONGTEXT NULL,
    `name` LONGTEXT NOT NULL,
    `type` LONGTEXT NOT NULL,
    `coverImage` LONGTEXT NOT NULL,
    `images` JSON NOT NULL,
    `tags` JSON NOT NULL,
    `address` LONGTEXT NOT NULL,
    `latitude` DOUBLE NOT NULL,
    `longitude` DOUBLE NOT NULL,
    `rating` DOUBLE NOT NULL DEFAULT 4.8,
    `reviewCount` INTEGER NOT NULL DEFAULT 0,
    `distance` DOUBLE NOT NULL DEFAULT 0,
    `minPrice` INTEGER NOT NULL,
    `isHot` BOOLEAN NOT NULL DEFAULT false,
    `announcement` LONGTEXT NULL,
    `description` LONGTEXT NOT NULL,
    `richContent` JSON NOT NULL,
    `features` JSON NOT NULL,
    `facilities` JSON NOT NULL,
    `checkInNotices` JSON NOT NULL,
    `cancellationPolicy` JSON NOT NULL,
    `reviews` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Campsite_cityId_status_idx`(`cityId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CampsiteSiteType` (
    `id` VARCHAR(191) NOT NULL,
    `campsiteId` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `description` LONGTEXT NOT NULL,
    `area` INTEGER NOT NULL,
    `capacity` INTEGER NOT NULL,
    `price` INTEGER NOT NULL,
    `totalStock` INTEGER NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CampsiteSiteType_campsiteId_sort_idx`(`campsiteId`, `sort`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CampsiteBooking` (
    `id` VARCHAR(191) NOT NULL,
    `orderNo` VARCHAR(191) NOT NULL,
    `campsiteId` VARCHAR(191) NOT NULL,
    `siteTypeId` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `checkInDate` DATETIME(3) NOT NULL,
    `checkOutDate` DATETIME(3) NOT NULL,
    `guests` INTEGER NOT NULL,
    `contactName` LONGTEXT NOT NULL,
    `contactPhone` LONGTEXT NOT NULL,
    `remark` LONGTEXT NULL,
    `couponId` LONGTEXT NULL,
    `contactId` LONGTEXT NULL,
    `insurancePlanId` LONGTEXT NULL,
    `insurancePlanName` LONGTEXT NULL,
    `additionalServices` JSON NOT NULL,
    `nights` INTEGER NOT NULL,
    `siteFee` INTEGER NOT NULL,
    `cleaningFee` INTEGER NOT NULL,
    `insuranceFee` INTEGER NOT NULL DEFAULT 0,
    `servicesFee` INTEGER NOT NULL DEFAULT 0,
    `couponDiscount` INTEGER NOT NULL DEFAULT 0,
    `totalAmount` INTEGER NOT NULL,
    `actualAmount` INTEGER NOT NULL,
    `commissionPlanId` LONGTEXT NULL,
    `commissionPlanVersion` INTEGER NULL,
    `commissionFeeSnapshot` JSON NULL,
    `attributionSnapshot` JSON NULL,
    `supplierCostSnapshot` JSON NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending_payment',
    `paymentDeadline` DATETIME(3) NOT NULL,
    `cancelledAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CampsiteBooking_orderNo_key`(`orderNo`),
    INDEX `CampsiteBooking_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `CampsiteBooking_campsiteId_checkInDate_checkOutDate_idx`(`campsiteId`, `checkInDate`, `checkOutDate`),
    INDEX `CampsiteBooking_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CampsiteBookingPayment` (
    `id` VARCHAR(191) NOT NULL,
    `paymentNo` VARCHAR(191) NOT NULL,
    `bookingId` VARCHAR(191) NOT NULL,
    `orderNo` LONGTEXT NOT NULL,
    `paymentMethod` LONGTEXT NOT NULL,
    `amount` INTEGER NOT NULL,
    `status` LONGTEXT NOT NULL,
    `paymentParams` JSON NULL,
    `paidAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CampsiteBookingPayment_paymentNo_key`(`paymentNo`),
    INDEX `CampsiteBookingPayment_bookingId_createdAt_idx`(`bookingId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CampsiteSiteCalendar` (
    `id` VARCHAR(191) NOT NULL,
    `siteTypeId` VARCHAR(191) NOT NULL,
    `date` DATETIME(3) NOT NULL,
    `price` INTEGER NOT NULL,
    `stock` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'available',
    `remark` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CampsiteSiteCalendar_siteTypeId_date_idx`(`siteTypeId`, `date`),
    UNIQUE INDEX `CampsiteSiteCalendar_siteTypeId_date_key`(`siteTypeId`, `date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CampsiteBookingRefund` (
    `id` VARCHAR(191) NOT NULL,
    `refundNo` VARCHAR(191) NOT NULL,
    `bookingId` VARCHAR(191) NOT NULL,
    `orderNo` VARCHAR(191) NOT NULL,
    `paymentId` VARCHAR(191) NOT NULL,
    `paymentNo` LONGTEXT NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `amount` INTEGER NOT NULL,
    `reason` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `reviewRemark` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CampsiteBookingRefund_refundNo_key`(`refundNo`),
    INDEX `CampsiteBookingRefund_bookingId_createdAt_idx`(`bookingId`, `createdAt`),
    INDEX `CampsiteBookingRefund_orderNo_createdAt_idx`(`orderNo`, `createdAt`),
    INDEX `CampsiteBookingRefund_accountId_status_createdAt_idx`(`accountId`, `status`, `createdAt`),
    INDEX `CampsiteBookingRefund_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Tour` (
    `id` VARCHAR(191) NOT NULL,
    `supplierType` VARCHAR(191) NOT NULL DEFAULT 'direct',
    `supplierName` LONGTEXT NULL,
    `supplierContactName` LONGTEXT NULL,
    `supplierContactPhone` LONGTEXT NULL,
    `supplierProductName` LONGTEXT NULL,
    `supplierProductCode` LONGTEXT NULL,
    `title` LONGTEXT NOT NULL,
    `coverImage` LONGTEXT NOT NULL,
    `images` JSON NOT NULL,
    `tags` JSON NOT NULL,
    `days` INTEGER NOT NULL,
    `minPeople` INTEGER NOT NULL,
    `maxPeople` INTEGER NOT NULL,
    `destination` LONGTEXT NOT NULL,
    `pricePerPerson` INTEGER NOT NULL,
    `childPrice` INTEGER NOT NULL,
    `isHot` BOOLEAN NOT NULL DEFAULT false,
    `announcement` LONGTEXT NULL,
    `itinerary` JSON NOT NULL,
    `priceIncludes` JSON NOT NULL,
    `priceExcludes` JSON NOT NULL,
    `bookingNotices` JSON NOT NULL,
    `cancellationPolicy` JSON NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Tour_status_isHot_sort_idx`(`status`, `isHot`, `sort`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `TourBatch` (
    `id` VARCHAR(191) NOT NULL,
    `tourId` VARCHAR(191) NOT NULL,
    `departureDate` DATETIME(3) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'recruiting',
    `currentPeople` INTEGER NOT NULL DEFAULT 0,
    `maxPeople` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `TourBatch_tourId_departureDate_idx`(`tourId`, `departureDate`),
    INDEX `TourBatch_status_departureDate_idx`(`status`, `departureDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `TourBatchCalendar` (
    `id` VARCHAR(191) NOT NULL,
    `batchId` VARCHAR(191) NOT NULL,
    `date` DATETIME(3) NOT NULL,
    `adultPrice` INTEGER NOT NULL,
    `childPrice` INTEGER NOT NULL,
    `stock` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'available',
    `remark` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `TourBatchCalendar_batchId_date_idx`(`batchId`, `date`),
    UNIQUE INDEX `TourBatchCalendar_batchId_date_key`(`batchId`, `date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `TourBooking` (
    `id` VARCHAR(191) NOT NULL,
    `orderNo` VARCHAR(191) NOT NULL,
    `tourId` VARCHAR(191) NOT NULL,
    `batchId` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `adults` INTEGER NOT NULL,
    `children` INTEGER NOT NULL,
    `guests` INTEGER NOT NULL,
    `contactName` LONGTEXT NOT NULL,
    `contactPhone` LONGTEXT NOT NULL,
    `idCard` LONGTEXT NOT NULL,
    `emergencyContact` LONGTEXT NOT NULL,
    `emergencyPhone` LONGTEXT NOT NULL,
    `remark` LONGTEXT NULL,
    `couponId` LONGTEXT NULL,
    `contactId` LONGTEXT NULL,
    `insurancePlanId` LONGTEXT NULL,
    `insurancePlanName` LONGTEXT NULL,
    `additionalServices` JSON NOT NULL,
    `adultFee` INTEGER NOT NULL,
    `childFee` INTEGER NOT NULL,
    `insuranceFee` INTEGER NOT NULL DEFAULT 0,
    `servicesFee` INTEGER NOT NULL DEFAULT 0,
    `couponDiscount` INTEGER NOT NULL DEFAULT 0,
    `totalAmount` INTEGER NOT NULL,
    `actualAmount` INTEGER NOT NULL,
    `commissionPlanId` LONGTEXT NULL,
    `commissionPlanVersion` INTEGER NULL,
    `commissionFeeSnapshot` JSON NULL,
    `attributionSnapshot` JSON NULL,
    `supplierCostSnapshot` JSON NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending_payment',
    `paymentDeadline` DATETIME(3) NOT NULL,
    `cancelledAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `TourBooking_orderNo_key`(`orderNo`),
    INDEX `TourBooking_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `TourBooking_tourId_batchId_createdAt_idx`(`tourId`, `batchId`, `createdAt`),
    INDEX `TourBooking_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `TourBookingPayment` (
    `id` VARCHAR(191) NOT NULL,
    `paymentNo` VARCHAR(191) NOT NULL,
    `bookingId` VARCHAR(191) NOT NULL,
    `orderNo` LONGTEXT NOT NULL,
    `paymentMethod` LONGTEXT NOT NULL,
    `amount` INTEGER NOT NULL,
    `status` LONGTEXT NOT NULL,
    `paymentParams` JSON NULL,
    `paidAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `TourBookingPayment_paymentNo_key`(`paymentNo`),
    INDEX `TourBookingPayment_bookingId_createdAt_idx`(`bookingId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `TourBookingRefund` (
    `id` VARCHAR(191) NOT NULL,
    `refundNo` VARCHAR(191) NOT NULL,
    `bookingId` VARCHAR(191) NOT NULL,
    `orderNo` VARCHAR(191) NOT NULL,
    `paymentId` VARCHAR(191) NOT NULL,
    `paymentNo` LONGTEXT NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `amount` INTEGER NOT NULL,
    `reason` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `reviewRemark` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `TourBookingRefund_refundNo_key`(`refundNo`),
    INDEX `TourBookingRefund_bookingId_createdAt_idx`(`bookingId`, `createdAt`),
    INDEX `TourBookingRefund_orderNo_createdAt_idx`(`orderNo`, `createdAt`),
    INDEX `TourBookingRefund_accountId_status_createdAt_idx`(`accountId`, `status`, `createdAt`),
    INDEX `TourBookingRefund_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Store` (
    `mallViewingCapacity` INTEGER NOT NULL DEFAULT 1,
    `staticParkingOutdoor` BOOLEAN NOT NULL DEFAULT false,
    `staticParkingIndoor` BOOLEAN NOT NULL DEFAULT false,
    `id` VARCHAR(191) NOT NULL,
    `cityId` VARCHAR(191) NOT NULL,
    `storeType` VARCHAR(191) NOT NULL DEFAULT 'direct',
    `ownerPartnerId` VARCHAR(191) NULL,
    `supportsCrossStoreReturn` BOOLEAN NOT NULL DEFAULT false,
    `name` LONGTEXT NOT NULL,
    `address` LONGTEXT NOT NULL,
    `phone` LONGTEXT NOT NULL,
    `latitude` DOUBLE NOT NULL,
    `longitude` DOUBLE NOT NULL,
    `businessHours` LONGTEXT NOT NULL,
    `openingDate` LONGTEXT NULL,
    `description` LONGTEXT NULL,
    `images` JSON NOT NULL,
    `facilities` JSON NOT NULL,
    `services` JSON NOT NULL,
    `serviceCapabilities` JSON NULL,
    `serviceFeeRules` JSON NULL,
    `crossStoreReturnRules` JSON NULL,
    `notificationReceivers` JSON NULL,
    `defaultAssignees` JSON NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `serviceArea` JSON NULL,
    `vehicleCount` INTEGER NOT NULL DEFAULT 0,
    `rating` DOUBLE NOT NULL DEFAULT 4.8,
    `reviewCount` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Store_cityId_status_idx`(`cityId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `EnterpriseBookingRequest` (
    `id` VARCHAR(191) NOT NULL,
    `requestNo` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `companyName` LONGTEXT NOT NULL,
    `contactName` LONGTEXT NOT NULL,
    `contactPhone` LONGTEXT NOT NULL,
    `contactEmail` LONGTEXT NULL,
    `businessScenario` VARCHAR(191) NOT NULL,
    `vehicleCount` INTEGER NOT NULL,
    `attendeeCount` INTEGER NOT NULL,
    `startTime` DATETIME(3) NOT NULL,
    `endTime` DATETIME(3) NOT NULL,
    `pickupCity` LONGTEXT NULL,
    `pickupStoreId` VARCHAR(191) NULL,
    `returnStoreId` VARCHAR(191) NULL,
    `itinerary` LONGTEXT NULL,
    `budgetAmount` INTEGER NULL,
    `contractRequired` BOOLEAN NOT NULL DEFAULT true,
    `invoiceRequired` BOOLEAN NOT NULL DEFAULT true,
    `creditRequired` BOOLEAN NOT NULL DEFAULT false,
    `settlementMethod` VARCHAR(191) NOT NULL DEFAULT 'offline_bank_transfer',
    `contractStatus` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `invoiceStatus` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `creditStatus` VARCHAR(191) NOT NULL DEFAULT 'not_required',
    `settlementStatus` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `riskNotes` LONGTEXT NULL,
    `reviewRemark` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewedById` VARCHAR(191) NULL,
    `approvedAt` DATETIME(3) NULL,
    `rejectedAt` DATETIME(3) NULL,
    `metadata` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `EnterpriseBookingRequest_requestNo_key`(`requestNo`),
    INDEX `EnterpriseBookingRequest_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `EnterpriseBookingRequest_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `EnterpriseBookingRequest_businessScenario_status_createdAt_idx`(`businessScenario`, `status`, `createdAt`),
    INDEX `EnterpriseBookingRequest_pickupStoreId_startTime_idx`(`pickupStoreId`, `startTime`),
    INDEX `EnterpriseBookingRequest_returnStoreId_endTime_idx`(`returnStoreId`, `endTime`),
    INDEX `EnterpriseBookingRequest_settlementStatus_createdAt_idx`(`settlementStatus`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `StoreOperationLog` (
    `id` VARCHAR(191) NOT NULL,
    `storeId` VARCHAR(191) NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `operatorId` LONGTEXT NULL,
    `reason` LONGTEXT NULL,
    `before` JSON NULL,
    `after` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StoreOperationLog_storeId_createdAt_idx`(`storeId`, `createdAt`),
    INDEX `StoreOperationLog_action_createdAt_idx`(`action`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Vehicle` (
    `id` VARCHAR(191) NOT NULL,
    `vehicleType` VARCHAR(191) NOT NULL DEFAULT '',
    `businessForms` JSON NOT NULL,
    `brandModelProfileId` VARCHAR(191) NULL,
    `storeId` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `brand` LONGTEXT NOT NULL,
    `model` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL,
    `rentalBasePriceCents` INTEGER NOT NULL,
    `seats` INTEGER NOT NULL,
    `beds` INTEGER NOT NULL,
    `transmission` LONGTEXT NOT NULL,
    `fuelType` LONGTEXT NOT NULL,
    `richContent` JSON NOT NULL,
    `image` LONGTEXT NOT NULL,
    `images` JSON NOT NULL,
    `features` JSON NOT NULL,
    `parameters` JSON NULL,
    `dimensions` JSON NULL,
    `tags` JSON NOT NULL,
    `licensePlate` VARCHAR(191) NULL,
    `sourceType` VARCHAR(191) NOT NULL DEFAULT 'self_operated',
    `sourceOwnerId` LONGTEXT NULL,
    `intakeAt` DATETIME(3) NULL,
    `operationCertificateNo` LONGTEXT NULL,
    `insuranceStatus` LONGTEXT NULL,
    `insuranceExpireAt` DATETIME(3) NULL,
    `inspectionExpireAt` DATETIME(3) NULL,
    `nextMaintenanceAt` DATETIME(3) NULL,
    `assetOwner` LONGTEXT NULL,
    `adminNotes` LONGTEXT NULL,
    `telematicsProvider` VARCHAR(191) NULL,
    `telematicsDeviceId` VARCHAR(191) NULL,
    `telematicsBindingStatus` VARCHAR(191) NOT NULL DEFAULT 'unbound',
    `telematicsActivatedAt` DATETIME(3) NULL,
    `telematicsLastEventAt` DATETIME(3) NULL,
    `rating` DOUBLE NOT NULL DEFAULT 4.8,
    `reviewCount` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Vehicle_licensePlate_key`(`licensePlate`),
    UNIQUE INDEX `Vehicle_telematicsDeviceId_key`(`telematicsDeviceId`),
    INDEX `Vehicle_brandModelProfileId_idx`(`brandModelProfileId`),
    INDEX `Vehicle_storeId_status_idx`(`storeId`, `status`),
    INDEX `Vehicle_sourceType_status_idx`(`sourceType`, `status`),
    INDEX `Vehicle_telematicsProvider_telematicsBindingStatus_idx`(`telematicsProvider`, `telematicsBindingStatus`),
    INDEX `Vehicle_telematicsLastEventAt_idx`(`telematicsLastEventAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `BrandModelProfile` (
    `id` VARCHAR(191) NOT NULL,
    `brand` VARCHAR(191) NOT NULL,
    `model` VARCHAR(191) NOT NULL,
    `vehicleType` VARCHAR(191) NOT NULL,
    `images` JSON NOT NULL,
    `seats` INTEGER NOT NULL DEFAULT 0,
    `beds` INTEGER NOT NULL DEFAULT 0,
    `dimensions` JSON NOT NULL,
    `fuelType` VARCHAR(191) NOT NULL DEFAULT '',
    `transmission` VARCHAR(191) NOT NULL DEFAULT '',
    `features` JSON NOT NULL,
    `parameters` JSON NULL,
    `source` JSON NULL,
    `richContent` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `confirmedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `BrandModelProfile_brand_model_idx`(`brand`, `model`),
    INDEX `BrandModelProfile_vehicleType_status_idx`(`vehicleType`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleCostRecord` (
    `id` VARCHAR(191) NOT NULL,
    `vehicleId` VARCHAR(191) NOT NULL,
    `costType` VARCHAR(191) NOT NULL,
    `amountCents` INTEGER NOT NULL,
    `effectiveFrom` DATETIME(3) NOT NULL,
    `effectiveTo` DATETIME(3) NULL,
    `source` LONGTEXT NULL,
    `remark` LONGTEXT NULL,
    `createdById` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `VehicleCostRecord_vehicleId_costType_effectiveFrom_idx`(`vehicleId`, `costType`, `effectiveFrom`),
    INDEX `VehicleCostRecord_costType_effectiveFrom_effectiveTo_idx`(`costType`, `effectiveFrom`, `effectiveTo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleMasterDataArchive` (
    `id` VARCHAR(191) NOT NULL,
    `source` VARCHAR(191) NOT NULL,
    `sourceId` VARCHAR(191) NOT NULL,
    `payload` JSON NOT NULL,
    `archivedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `VehicleMasterDataArchive_source_sourceId_key`(`source`, `sourceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleOperationRecord` (
    `id` VARCHAR(191) NOT NULL,
    `vehicleId` VARCHAR(191) NOT NULL,
    `recordType` VARCHAR(191) NOT NULL,
    `title` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'completed',
    `occurredAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `costCents` INTEGER NOT NULL DEFAULT 0,
    `mileage` INTEGER NULL,
    `handlerName` LONGTEXT NULL,
    `description` LONGTEXT NULL,
    `attachments` JSON NOT NULL,
    `createdById` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `VehicleOperationRecord_vehicleId_occurredAt_idx`(`vehicleId`, `occurredAt`),
    INDEX `VehicleOperationRecord_recordType_occurredAt_idx`(`recordType`, `occurredAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleTransferRecord` (
    `id` VARCHAR(191) NOT NULL,
    `vehicleId` VARCHAR(191) NOT NULL,
    `fromStoreId` VARCHAR(191) NOT NULL,
    `toStoreId` VARCHAR(191) NOT NULL,
    `statusAfterTransfer` LONGTEXT NULL,
    `reason` LONGTEXT NOT NULL,
    `scheduledAt` DATETIME(3) NULL,
    `transferredAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdById` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `batchId` VARCHAR(191) NULL,

    INDEX `VehicleTransferRecord_vehicleId_transferredAt_idx`(`vehicleId`, `transferredAt`),
    INDEX `VehicleTransferRecord_fromStoreId_transferredAt_idx`(`fromStoreId`, `transferredAt`),
    INDEX `VehicleTransferRecord_toStoreId_transferredAt_idx`(`toStoreId`, `transferredAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `HostingVehicleModel` (
    `id` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `brand` LONGTEXT NOT NULL,
    `image` LONGTEXT NOT NULL,
    `images` JSON NOT NULL,
    `price` INTEGER NOT NULL,
    `seats` INTEGER NOT NULL,
    `beds` INTEGER NOT NULL,
    `transmission` LONGTEXT NOT NULL,
    `length` INTEGER NOT NULL,
    `width` INTEGER NOT NULL,
    `height` INTEGER NOT NULL,
    `weight` INTEGER NOT NULL,
    `fuelType` LONGTEXT NOT NULL,
    `displacement` LONGTEXT NOT NULL,
    `minMonthlyIncome` INTEGER NOT NULL,
    `profitShare` INTEGER NOT NULL,
    `estimatedYearlyIncome` INTEGER NOT NULL,
    `subsidyPolicy` LONGTEXT NOT NULL,
    `insurance` LONGTEXT NOT NULL,
    `description` LONGTEXT NOT NULL,
    `detailedFeatures` JSON NOT NULL,
    `isPopular` BOOLEAN NOT NULL DEFAULT false,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `HostingPurchaseApplication` (
    `id` VARCHAR(191) NOT NULL,
    `applicationNo` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `modelId` VARCHAR(191) NOT NULL,
    `source` LONGTEXT NOT NULL,
    `contactName` LONGTEXT NOT NULL,
    `contactPhone` LONGTEXT NOT NULL,
    `city` LONGTEXT NULL,
    `purchaseMethod` LONGTEXT NULL,
    `budget` INTEGER NULL,
    `remark` LONGTEXT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `reviewRemark` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `HostingPurchaseApplication_applicationNo_key`(`applicationNo`),
    INDEX `HostingPurchaseApplication_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `HostingPurchaseApplication_modelId_createdAt_idx`(`modelId`, `createdAt`),
    INDEX `HostingPurchaseApplication_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `HostingOwnerCarApplication` (
    `id` VARCHAR(191) NOT NULL,
    `applicationNo` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `ownerName` LONGTEXT NOT NULL,
    `phone` LONGTEXT NOT NULL,
    `cityId` VARCHAR(191) NOT NULL,
    `storeId` VARCHAR(191) NOT NULL,
    `licenseAssetId` LONGTEXT NOT NULL,
    `photoAssetIds` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `reviewRemark` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewedById` VARCHAR(191) NULL,
    `assetStatus` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `mediaStatus` VARCHAR(191) NOT NULL DEFAULT 'ready',
    `mediaOperationKey` VARCHAR(191) NULL,
    `licenseUploadSessionId` LONGTEXT NULL,
    `photoUploadSessionId` LONGTEXT NULL,
    `vehicleId` VARCHAR(191) NULL,
    `bindingId` VARCHAR(191) NULL,
    `contractNo` LONGTEXT NULL,
    `onboardedAt` DATETIME(3) NULL,
    `assetSnapshot` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `HostingOwnerCarApplication_applicationNo_key`(`applicationNo`),
    UNIQUE INDEX `HostingOwnerCarApplication_mediaOperationKey_key`(`mediaOperationKey`),
    INDEX `HostingOwnerCarApplication_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `HostingOwnerCarApplication_cityId_createdAt_idx`(`cityId`, `createdAt`),
    INDEX `HostingOwnerCarApplication_storeId_createdAt_idx`(`storeId`, `createdAt`),
    INDEX `HostingOwnerCarApplication_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `HostingOwnerCarApplication_assetStatus_updatedAt_idx`(`assetStatus`, `updatedAt`),
    INDEX `HostingOwnerCarApplication_vehicleId_idx`(`vehicleId`),
    INDEX `HostingOwnerCarApplication_bindingId_idx`(`bindingId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `MediaPromotionJob` (
    `id` VARCHAR(191) NOT NULL,
    `operationKey` VARCHAR(191) NOT NULL,
    `ownerType` VARCHAR(191) NOT NULL,
    `ownerId` VARCHAR(191) NOT NULL,
    `actorId` LONGTEXT NOT NULL,
    `requestHash` LONGTEXT NULL,
    `plan` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `nextAttemptAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `leaseUntil` DATETIME(3) NULL,
    `leaseToken` LONGTEXT NULL,
    `lastError` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `MediaPromotionJob_operationKey_key`(`operationKey`),
    INDEX `MediaPromotionJob_status_nextAttemptAt_idx`(`status`, `nextAttemptAt`),
    INDEX `MediaPromotionJob_leaseUntil_idx`(`leaseUntil`),
    INDEX `MediaPromotionJob_ownerType_ownerId_idx`(`ownerType`, `ownerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `HostingVehicleBinding` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `vehicleId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `sourceType` LONGTEXT NOT NULL,
    `plateNumber` LONGTEXT NOT NULL,
    `location` LONGTEXT NULL,
    `insuranceStatus` LONGTEXT NULL,
    `nextMaintenanceAt` DATETIME(3) NULL,
    `contractNo` LONGTEXT NULL,
    `contractStatus` VARCHAR(191) NOT NULL DEFAULT 'active',
    `contractSignedAt` DATETIME(3) NULL,
    `contractStartDate` DATETIME(3) NULL,
    `contractEndDate` DATETIME(3) NULL,
    `contractFileUrl` LONGTEXT NULL,
    `signatureAssetUrl` LONGTEXT NULL,
    `revenueSharePercent` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `HostingVehicleBinding_accountId_status_createdAt_idx`(`accountId`, `status`, `createdAt`),
    INDEX `HostingVehicleBinding_vehicleId_createdAt_idx`(`vehicleId`, `createdAt`),
    UNIQUE INDEX `HostingVehicleBinding_accountId_vehicleId_key`(`accountId`, `vehicleId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CrowdfundingModel` (
    `id` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `brand` LONGTEXT NOT NULL,
    `thumbnail` LONGTEXT NOT NULL,
    `images` JSON NOT NULL,
    `purchasePrice` INTEGER NOT NULL,
    `suggestedShares` INTEGER NOT NULL,
    `suggestedPricePerShare` INTEGER NOT NULL,
    `estimatedMonthlyIncome` INTEGER NOT NULL,
    `estimatedAnnualReturn` DOUBLE NOT NULL,
    `description` LONGTEXT NOT NULL,
    `specifications` JSON NOT NULL,
    `isRecommended` BOOLEAN NOT NULL DEFAULT false,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CrowdfundingProject` (
    `id` VARCHAR(191) NOT NULL,
    `projectNo` VARCHAR(191) NOT NULL,
    `modelId` VARCHAR(191) NOT NULL,
    `initiatorId` VARCHAR(191) NOT NULL,
    `title` LONGTEXT NOT NULL,
    `description` LONGTEXT NOT NULL,
    `images` JSON NOT NULL,
    `totalShares` INTEGER NOT NULL,
    `pricePerShare` INTEGER NOT NULL,
    `targetAmount` INTEGER NOT NULL,
    `soldShares` INTEGER NOT NULL DEFAULT 0,
    `participantCount` INTEGER NOT NULL DEFAULT 0,
    `estimatedMonthlyIncome` INTEGER NOT NULL,
    `estimatedAnnualReturn` DOUBLE NOT NULL,
    `durationDays` INTEGER NOT NULL,
    `contactName` LONGTEXT NOT NULL,
    `contactPhone` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `reviewRemark` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewedById` VARCHAR(191) NULL,
    `startTime` DATETIME(3) NULL,
    `endTime` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CrowdfundingProject_projectNo_key`(`projectNo`),
    INDEX `CrowdfundingProject_modelId_createdAt_idx`(`modelId`, `createdAt`),
    INDEX `CrowdfundingProject_initiatorId_createdAt_idx`(`initiatorId`, `createdAt`),
    INDEX `CrowdfundingProject_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CrowdfundingSubscription` (
    `id` VARCHAR(191) NOT NULL,
    `subscriptionNo` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `shareCount` INTEGER NOT NULL,
    `amount` INTEGER NOT NULL,
    `contactName` LONGTEXT NOT NULL,
    `contactPhone` LONGTEXT NOT NULL,
    `remark` LONGTEXT NULL,
    `riskDisclosureVersion` VARCHAR(191) NULL,
    `riskConfirmedAt` DATETIME(3) NULL,
    `riskConfirmText` LONGTEXT NULL,
    `suitabilityAnswers` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CrowdfundingSubscription_subscriptionNo_key`(`subscriptionNo`),
    INDEX `CrowdfundingSubscription_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `CrowdfundingSubscription_projectId_createdAt_idx`(`projectId`, `createdAt`),
    INDEX `CrowdfundingSubscription_projectId_accountId_idx`(`projectId`, `accountId`),
    INDEX `CrowdfundingSubscription_riskDisclosureVersion_riskConfirmed_idx`(`riskDisclosureVersion`, `riskConfirmedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CrowdfundingShareListing` (
    `id` VARCHAR(191) NOT NULL,
    `listingNo` VARCHAR(191) NOT NULL,
    `subscriptionId` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `sellerId` VARCHAR(191) NOT NULL,
    `buyerId` VARCHAR(191) NULL,
    `shares` INTEGER NOT NULL,
    `pricePerShare` INTEGER NOT NULL,
    `referencePrice` INTEGER NOT NULL,
    `totalAmount` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'listing',
    `paymentMethod` LONGTEXT NULL,
    `exitRuleVersion` VARCHAR(191) NULL,
    `exitConfirmedAt` DATETIME(3) NULL,
    `exitConfirmText` LONGTEXT NULL,
    `listedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completedAt` DATETIME(3) NULL,
    `cancelledAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CrowdfundingShareListing_listingNo_key`(`listingNo`),
    INDEX `CrowdfundingShareListing_subscriptionId_status_createdAt_idx`(`subscriptionId`, `status`, `createdAt`),
    INDEX `CrowdfundingShareListing_projectId_status_createdAt_idx`(`projectId`, `status`, `createdAt`),
    INDEX `CrowdfundingShareListing_sellerId_status_createdAt_idx`(`sellerId`, `status`, `createdAt`),
    INDEX `CrowdfundingShareListing_buyerId_status_createdAt_idx`(`buyerId`, `status`, `createdAt`),
    INDEX `CrowdfundingShareListing_exitRuleVersion_exitConfirmedAt_idx`(`exitRuleVersion`, `exitConfirmedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CrowdfundingIncomeRecord` (
    `id` VARCHAR(191) NOT NULL,
    `incomeNo` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `listingId` VARCHAR(191) NULL,
    `amount` INTEGER NOT NULL,
    `withdrawnAmount` INTEGER NOT NULL DEFAULT 0,
    `pendingWithdrawalAmount` INTEGER NOT NULL DEFAULT 0,
    `type` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'available',
    `title` LONGTEXT NOT NULL,
    `description` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CrowdfundingIncomeRecord_incomeNo_key`(`incomeNo`),
    INDEX `CrowdfundingIncomeRecord_accountId_status_createdAt_idx`(`accountId`, `status`, `createdAt`),
    INDEX `CrowdfundingIncomeRecord_projectId_createdAt_idx`(`projectId`, `createdAt`),
    INDEX `CrowdfundingIncomeRecord_listingId_createdAt_idx`(`listingId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CrowdfundingIncomeWithdrawal` (
    `id` VARCHAR(191) NOT NULL,
    `withdrawalNo` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `amount` INTEGER NOT NULL,
    `method` LONGTEXT NOT NULL,
    `accountInfo` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CrowdfundingIncomeWithdrawal_withdrawalNo_key`(`withdrawalNo`),
    INDEX `CrowdfundingIncomeWithdrawal_accountId_status_createdAt_idx`(`accountId`, `status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleFavorite` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `vehicleId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `VehicleFavorite_accountId_vehicleId_key`(`accountId`, `vehicleId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleLock` (
    `id` VARCHAR(191) NOT NULL,
    `vehicleId` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `orderNo` LONGTEXT NULL,
    `startDate` DATETIME(3) NOT NULL,
    `endDate` DATETIME(3) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `releasedAt` DATETIME(3) NULL,
    `lockType` VARCHAR(191) NOT NULL DEFAULT 'customer_order',
    `reason` LONGTEXT NULL,
    `createdById` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `VehicleLock_vehicleId_releasedAt_expiresAt_idx`(`vehicleId`, `releasedAt`, `expiresAt`),
    INDEX `VehicleLock_lockType_createdAt_idx`(`lockType`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Order` (
    `pricingSnapshot` JSON NULL,
    `vehicleCostSnapshot` JSON NULL,
    `id` VARCHAR(191) NOT NULL,
    `orderNo` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `vehicleId` VARCHAR(191) NOT NULL,
    `pickupStoreId` VARCHAR(191) NOT NULL,
    `returnStoreId` VARCHAR(191) NOT NULL,
    `pickupTime` DATETIME(3) NOT NULL,
    `returnTime` DATETIME(3) NOT NULL,
    `status` LONGTEXT NOT NULL,
    `inventoryDecisionStatus` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `inventoryDecisionReason` LONGTEXT NULL,
    `inventoryDecisionAt` DATETIME(3) NULL,
    `inventoryDecisionById` LONGTEXT NULL,
    `paymentDeadline` DATETIME(3) NULL,
    `pricingVersion` INTEGER NOT NULL DEFAULT 1,
    `totalAmount` INTEGER NOT NULL,
    `actualAmount` INTEGER NOT NULL,
    `commissionPlanId` LONGTEXT NULL,
    `commissionPlanVersion` INTEGER NULL,
    `commissionFeeSnapshot` JSON NULL,
    `commissionFrozenAt` DATETIME(3) NULL,
    `attributionSnapshot` JSON NULL,
    `insuranceType` LONGTEXT NULL,
    `insurancePlanName` LONGTEXT NULL,
    `additionalServices` JSON NOT NULL,
    `serviceFee` INTEGER NOT NULL DEFAULT 0,
    `couponId` LONGTEXT NULL,
    `remarks` LONGTEXT NULL,
    `contactName` LONGTEXT NOT NULL,
    `contactPhone` LONGTEXT NOT NULL,
    `contactIdCard` LONGTEXT NULL,
    `contactDriverLicense` LONGTEXT NULL,
    `customerHiddenAt` DATETIME(3) NULL,
    `archivedAt` DATETIME(3) NULL,
    `archivedById` LONGTEXT NULL,
    `archiveReason` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Order_orderNo_key`(`orderNo`),
    INDEX `Order_accountId_customerHiddenAt_createdAt_idx`(`accountId`, `customerHiddenAt`, `createdAt`),
    INDEX `Order_archivedAt_createdAt_idx`(`archivedAt`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SalesTransactionOrder` (
    `id` VARCHAR(191) NOT NULL,
    `orderNo` VARCHAR(191) NOT NULL,
    `businessType` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `buyerAccountId` VARCHAR(191) NULL,
    `ownerPartyId` VARCHAR(191) NULL,
    `salesPartyId` VARCHAR(191) NULL,
    `resourceId` LONGTEXT NULL,
    `resourceSnapshot` JSON NOT NULL,
    `feeSnapshot` JSON NOT NULL,
    `attributionSnapshot` JSON NULL,
    `supplierSettlementSnapshot` JSON NULL,
    `listingId` VARCHAR(191) NULL,
    `quoteId` LONGTEXT NULL,
    `vehicleId` VARCHAR(191) NULL,
    `brandModelProfileId` LONGTEXT NULL,
    `consignmentMandateId` LONGTEXT NULL,
    `saleMode` LONGTEXT NULL,
    `totalAmountCents` INTEGER NOT NULL,
    `paidAmountCents` INTEGER NOT NULL DEFAULT 0,
    `refundedAmountCents` INTEGER NOT NULL DEFAULT 0,
    `commissionPlanId` LONGTEXT NULL,
    `commissionPlanVersion` INTEGER NULL,
    `commissionFrozenAt` DATETIME(3) NULL,
    `createdById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SalesTransactionOrder_orderNo_key`(`orderNo`),
    INDEX `SalesTransactionOrder_businessType_status_createdAt_idx`(`businessType`, `status`, `createdAt`),
    INDEX `SalesTransactionOrder_buyerAccountId_createdAt_idx`(`buyerAccountId`, `createdAt`),
    INDEX `SalesTransactionOrder_ownerPartyId_createdAt_idx`(`ownerPartyId`, `createdAt`),
    INDEX `SalesTransactionOrder_salesPartyId_createdAt_idx`(`salesPartyId`, `createdAt`),
    INDEX `SalesTransactionOrder_listingId_createdAt_idx`(`listingId`, `createdAt`),
    INDEX `SalesTransactionOrder_vehicleId_status_idx`(`vehicleId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `MallDeliveryTask` (
    `id` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `storeId` VARCHAR(191) NOT NULL,
    `assigneeId` VARCHAR(191) NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `evidence` JSON NULL,
    `expectedVersion` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `MallDeliveryTask_storeId_status_updatedAt_idx`(`storeId`, `status`, `updatedAt`),
    INDEX `MallDeliveryTask_assigneeId_status_updatedAt_idx`(`assigneeId`, `status`, `updatedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleSalesReservation` (
    `id` VARCHAR(191) NOT NULL,
    `vehicleId` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `listingId` VARCHAR(191) NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `expiresAt` DATETIME(3) NOT NULL,
    `releasedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `VehicleSalesReservation_orderId_createdAt_idx`(`orderId`, `createdAt`),
    INDEX `VehicleSalesReservation_status_expiresAt_idx`(`status`, `expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SalesListing` (
    `id` VARCHAR(191) NOT NULL,
    `listingType` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `title` LONGTEXT NOT NULL,
    `brandModelProfileId` LONGTEXT NULL,
    `vehicleId` VARCHAR(191) NULL,
    `storeId` VARCHAR(191) NULL,
    `sourceType` LONGTEXT NULL,
    `consignmentMandateId` LONGTEXT NULL,
    `currentQuoteId` VARCHAR(191) NULL,
    `publishedRevisionId` VARCHAR(191) NULL,
    `pendingRevisionId` VARCHAR(191) NULL,
    `media` JSON NOT NULL,
    `publicSnapshot` JSON NOT NULL,
    `createdById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SalesListing_currentQuoteId_key`(`currentQuoteId`),
    UNIQUE INDEX `SalesListing_publishedRevisionId_key`(`publishedRevisionId`),
    UNIQUE INDEX `SalesListing_pendingRevisionId_key`(`pendingRevisionId`),
    INDEX `SalesListing_listingType_status_createdAt_idx`(`listingType`, `status`, `createdAt`),
    INDEX `SalesListing_vehicleId_status_idx`(`vehicleId`, `status`),
    INDEX `SalesListing_storeId_status_createdAt_idx`(`storeId`, `status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SalesListingRevision` (
    `id` VARCHAR(191) NOT NULL,
    `listingId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending_review',
    `title` LONGTEXT NOT NULL,
    `media` JSON NOT NULL,
    `publicSnapshot` JSON NOT NULL,
    `quoteId` VARCHAR(191) NOT NULL,
    `createdById` LONGTEXT NOT NULL,
    `reviewedById` LONGTEXT NULL,
    `reviewReason` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SalesListingRevision_listingId_status_idx`(`listingId`, `status`),
    UNIQUE INDEX `SalesListingRevision_listingId_version_key`(`listingId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SalesListingQuote` (
    `id` VARCHAR(191) NOT NULL,
    `listingId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,
    `amountCents` INTEGER NOT NULL,
    `depositCents` INTEGER NULL,
    `validUntil` DATETIME(3) NULL,
    `snapshot` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `createdById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SalesListingQuote_listingId_status_idx`(`listingId`, `status`),
    UNIQUE INDEX `SalesListingQuote_listingId_version_key`(`listingId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ConsignmentMandate` (
    `id` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'submitted',
    `ownerAccountId` VARCHAR(191) NOT NULL,
    `vehicleId` VARCHAR(191) NULL,
    `storeId` LONGTEXT NULL,
    `applicationId` VARCHAR(191) NULL,
    `evaluation` JSON NOT NULL,
    `authorization` JSON NOT NULL,
    `settlement` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ConsignmentMandate_applicationId_key`(`applicationId`),
    INDEX `ConsignmentMandate_ownerAccountId_createdAt_idx`(`ownerAccountId`, `createdAt`),
    INDEX `ConsignmentMandate_vehicleId_status_idx`(`vehicleId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ConsignmentSettlementRevision` (
    `id` VARCHAR(191) NOT NULL,
    `mandateId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,
    `status` LONGTEXT NOT NULL,
    `snapshot` JSON NOT NULL,
    `createdById` LONGTEXT NOT NULL,
    `reviewedById` LONGTEXT NULL,
    `paidRecordedById` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ConsignmentSettlementRevision_mandateId_createdAt_idx`(`mandateId`, `createdAt`),
    UNIQUE INDEX `ConsignmentSettlementRevision_mandateId_version_key`(`mandateId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SalesLead` (
    `customerIdentityId` VARCHAR(191) NULL,
    `inquiryId` VARCHAR(191) NULL,
    `assigneeId` VARCHAR(191) NULL,
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `listingId` VARCHAR(191) NULL,
    `message` LONGTEXT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'new',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SalesLead_inquiryId_key`(`inquiryId`),
    INDEX `SalesLead_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `SalesLead_listingId_status_createdAt_idx`(`listingId`, `status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleViewingAppointment` (
    `idempotencyKey` VARCHAR(191) NULL,
    `requestDigest` LONGTEXT NULL,
    `slotId` VARCHAR(191) NULL,
    `leadId` VARCHAR(191) NULL,
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `listingId` VARCHAR(191) NOT NULL,
    `storeId` LONGTEXT NULL,
    `startsAt` DATETIME(3) NOT NULL,
    `endsAt` DATETIME(3) NOT NULL,
    `contact` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'requested',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `VehicleViewingAppointment_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `VehicleViewingAppointment_listingId_startsAt_status_idx`(`listingId`, `startsAt`, `status`),
    INDEX `VehicleViewingAppointment_leadId_idx`(`leadId`),
    INDEX `VehicleViewingAppointment_slotId_status_idx`(`slotId`, `status`),
    UNIQUE INDEX `VehicleViewingAppointment_accountId_idempotencyKey_key`(`accountId`, `idempotencyKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `MallViewingSlot` (
    `id` VARCHAR(191) NOT NULL,
    `storeId` VARCHAR(191) NOT NULL,
    `startsAt` DATETIME(3) NOT NULL,
    `endsAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `MallViewingSlot_storeId_startsAt_key`(`storeId`, `startsAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleSaleApplication` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `vehicleId` LONGTEXT NULL,
    `brandModelText` LONGTEXT NULL,
    `contact` JSON NOT NULL,
    `vehicleInfo` JSON NOT NULL,
    `imageAssetIds` JSON NOT NULL,
    `storeId` LONGTEXT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'submitted',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `VehicleSaleApplication_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `VehicleSaleApplication_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SalesTransactionFinancialEvent` (
    `id` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `eventType` VARCHAR(191) NOT NULL,
    `reference` VARCHAR(191) NOT NULL,
    `amountCents` INTEGER NOT NULL,
    `evidence` JSON NOT NULL,
    `createdById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SalesTransactionFinancialEvent_orderId_eventType_createdAt_idx`(`orderId`, `eventType`, `createdAt`),
    UNIQUE INDEX `SalesTransactionFinancialEvent_orderId_eventType_reference_key`(`orderId`, `eventType`, `reference`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `OrderStatusLog` (
    `id` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `status` LONGTEXT NOT NULL,
    `message` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `OrderExtensionRequest` (
    `pricingSnapshot` JSON NULL,
    `vehicleCostSnapshot` JSON NULL,
    `id` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `extensionNo` VARCHAR(191) NOT NULL,
    `requestedDays` INTEGER NOT NULL,
    `originalReturnTime` DATETIME(3) NOT NULL,
    `newReturnTime` DATETIME(3) NOT NULL,
    `dailyPrice` INTEGER NOT NULL,
    `totalAmount` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending_payment',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `OrderExtensionRequest_extensionNo_key`(`extensionNo`),
    INDEX `OrderExtensionRequest_orderId_createdAt_idx`(`orderId`, `createdAt`),
    INDEX `OrderExtensionRequest_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `OrderIncidentReport` (
    `id` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `reportNo` VARCHAR(191) NOT NULL,
    `reportType` VARCHAR(191) NOT NULL,
    `description` LONGTEXT NOT NULL,
    `imageUrls` JSON NOT NULL,
    `contactPhone` LONGTEXT NOT NULL,
    `address` LONGTEXT NOT NULL,
    `latitude` DOUBLE NULL,
    `longitude` DOUBLE NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'reported',
    `followUpTaskId` VARCHAR(191) NULL,
    `operationRecordId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `OrderIncidentReport_reportNo_key`(`reportNo`),
    UNIQUE INDEX `OrderIncidentReport_followUpTaskId_key`(`followUpTaskId`),
    UNIQUE INDEX `OrderIncidentReport_operationRecordId_key`(`operationRecordId`),
    INDEX `OrderIncidentReport_orderId_createdAt_idx`(`orderId`, `createdAt`),
    INDEX `OrderIncidentReport_reportType_status_createdAt_idx`(`reportType`, `status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `OrderIncidentResolutionLedger` (
    `id` VARCHAR(191) NOT NULL,
    `resolutionNo` VARCHAR(191) NOT NULL,
    `incidentId` VARCHAR(191) NOT NULL,
    `reportNo` LONGTEXT NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `orderNo` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `responsibility` VARCHAR(191) NOT NULL,
    `claimStatus` VARCHAR(191) NOT NULL DEFAULT 'not_required',
    `claimAmount` INTEGER NOT NULL DEFAULT 0,
    `approvedClaimAmount` INTEGER NOT NULL DEFAULT 0,
    `compensationType` VARCHAR(191) NOT NULL DEFAULT 'none',
    `compensationAmount` INTEGER NOT NULL DEFAULT 0,
    `deductGuaranteeAmount` INTEGER NOT NULL DEFAULT 0,
    `resolution` LONGTEXT NOT NULL,
    `negotiationSummary` LONGTEXT NULL,
    `attachments` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `settledAt` DATETIME(3) NULL,
    `operatedAt` DATETIME(3) NULL,
    `operatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `OrderIncidentResolutionLedger_resolutionNo_key`(`resolutionNo`),
    INDEX `OrderIncidentResolutionLedger_incidentId_createdAt_idx`(`incidentId`, `createdAt`),
    INDEX `OrderIncidentResolutionLedger_orderId_createdAt_idx`(`orderId`, `createdAt`),
    INDEX `OrderIncidentResolutionLedger_orderNo_createdAt_idx`(`orderNo`, `createdAt`),
    INDEX `OrderIncidentResolutionLedger_accountId_status_createdAt_idx`(`accountId`, `status`, `createdAt`),
    INDEX `OrderIncidentResolutionLedger_responsibility_status_createdA_idx`(`responsibility`, `status`, `createdAt`),
    INDEX `OrderIncidentResolutionLedger_claimStatus_status_createdAt_idx`(`claimStatus`, `status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Payment` (
    `id` VARCHAR(191) NOT NULL,
    `paymentNo` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `orderNo` LONGTEXT NOT NULL,
    `paymentMethod` LONGTEXT NOT NULL,
    `amount` INTEGER NOT NULL,
    `status` LONGTEXT NOT NULL,
    `paymentParams` JSON NULL,
    `paidAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Payment_paymentNo_key`(`paymentNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `OrderIncidentExpenseReview` (
    `id` VARCHAR(191) NOT NULL,
    `expenseNo` VARCHAR(191) NOT NULL,
    `incidentId` VARCHAR(191) NOT NULL,
    `reportNo` LONGTEXT NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `orderNo` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `operationRecordId` VARCHAR(191) NULL,
    `expenseType` VARCHAR(191) NOT NULL,
    `vendorName` VARCHAR(191) NOT NULL,
    `invoiceNo` LONGTEXT NULL,
    `amount` INTEGER NOT NULL,
    `taxAmount` INTEGER NOT NULL DEFAULT 0,
    `taxValidationStatus` VARCHAR(191) NOT NULL DEFAULT 'unchecked',
    `taxValidationRemark` LONGTEXT NULL,
    `taxValidationAttachments` JSON NOT NULL,
    `taxValidatedAt` DATETIME(3) NULL,
    `taxValidatedById` LONGTEXT NULL,
    `description` LONGTEXT NULL,
    `attachments` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `reviewRemark` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `OrderIncidentExpenseReview_expenseNo_key`(`expenseNo`),
    INDEX `OrderIncidentExpenseReview_incidentId_createdAt_idx`(`incidentId`, `createdAt`),
    INDEX `OrderIncidentExpenseReview_orderId_createdAt_idx`(`orderId`, `createdAt`),
    INDEX `OrderIncidentExpenseReview_orderNo_createdAt_idx`(`orderNo`, `createdAt`),
    INDEX `OrderIncidentExpenseReview_accountId_status_createdAt_idx`(`accountId`, `status`, `createdAt`),
    INDEX `OrderIncidentExpenseReview_expenseType_status_createdAt_idx`(`expenseType`, `status`, `createdAt`),
    INDEX `OrderIncidentExpenseReview_taxValidationStatus_createdAt_idx`(`taxValidationStatus`, `createdAt`),
    INDEX `OrderIncidentExpenseReview_vendorName_createdAt_idx`(`vendorName`, `createdAt`),
    INDEX `OrderIncidentExpenseReview_operationRecordId_createdAt_idx`(`operationRecordId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `OrderIncidentVendorSettlementLedger` (
    `id` VARCHAR(191) NOT NULL,
    `settlementNo` VARCHAR(191) NOT NULL,
    `expenseId` VARCHAR(191) NOT NULL,
    `expenseNo` LONGTEXT NOT NULL,
    `incidentId` VARCHAR(191) NOT NULL,
    `reportNo` LONGTEXT NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `orderNo` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `operationRecordId` VARCHAR(191) NULL,
    `expenseType` VARCHAR(191) NOT NULL,
    `vendorName` VARCHAR(191) NOT NULL,
    `invoiceNo` LONGTEXT NULL,
    `payableAmount` INTEGER NOT NULL,
    `taxAmount` INTEGER NOT NULL DEFAULT 0,
    `payeeAccountName` LONGTEXT NULL,
    `payeeAccountNo` LONGTEXT NULL,
    `payeeBankName` LONGTEXT NULL,
    `plannedPayAt` DATETIME(3) NULL,
    `settlementRemark` LONGTEXT NULL,
    `attachments` JSON NOT NULL,
    `paidAmount` INTEGER NULL,
    `paymentMethod` LONGTEXT NULL,
    `paymentReferenceNo` LONGTEXT NULL,
    `paymentProofAttachments` JSON NOT NULL,
    `paymentRemark` LONGTEXT NULL,
    `paidAt` DATETIME(3) NULL,
    `paidById` LONGTEXT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `settledAt` DATETIME(3) NULL,
    `operatedAt` DATETIME(3) NULL,
    `operatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `OrderIncidentVendorSettlementLedger_settlementNo_key`(`settlementNo`),
    UNIQUE INDEX `OrderIncidentVendorSettlementLedger_expenseId_key`(`expenseId`),
    INDEX `OrderIncidentVendorSettlementLedger_incidentId_createdAt_idx`(`incidentId`, `createdAt`),
    INDEX `OrderIncidentVendorSettlementLedger_orderId_createdAt_idx`(`orderId`, `createdAt`),
    INDEX `OrderIncidentVendorSettlementLedger_orderNo_createdAt_idx`(`orderNo`, `createdAt`),
    INDEX `OrderIncidentVendorSettlementLedger_accountId_status_created_idx`(`accountId`, `status`, `createdAt`),
    INDEX `OrderIncidentVendorSettlementLedger_expenseType_status_creat_idx`(`expenseType`, `status`, `createdAt`),
    INDEX `OrderIncidentVendorSettlementLedger_vendorName_status_create_idx`(`vendorName`, `status`, `createdAt`),
    INDEX `OrderIncidentVendorSettlementLedger_operationRecordId_create_idx`(`operationRecordId`, `createdAt`),
    INDEX `OrderIncidentVendorSettlementLedger_status_paidAt_idx`(`status`, `paidAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `WalletTransaction` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `source` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'success',
    `amount` INTEGER NOT NULL,
    `balanceAfter` INTEGER NOT NULL,
    `description` LONGTEXT NOT NULL,
    `relatedType` LONGTEXT NULL,
    `relatedId` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `WalletTransaction_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `WalletTransaction_accountId_type_createdAt_idx`(`accountId`, `type`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `WalletFreezeLedger` (
    `id` VARCHAR(191) NOT NULL,
    `freezeNo` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `freezeType` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `amount` INTEGER NOT NULL,
    `remainingAmount` INTEGER NOT NULL,
    `deductedAmount` INTEGER NOT NULL DEFAULT 0,
    `releasedAmount` INTEGER NOT NULL DEFAULT 0,
    `reason` LONGTEXT NOT NULL,
    `releaseReason` LONGTEXT NULL,
    `deductReason` LONGTEXT NULL,
    `relatedType` VARCHAR(191) NULL,
    `relatedId` VARCHAR(191) NULL,
    `operatedAt` DATETIME(3) NULL,
    `operatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `WalletFreezeLedger_freezeNo_key`(`freezeNo`),
    INDEX `WalletFreezeLedger_accountId_status_createdAt_idx`(`accountId`, `status`, `createdAt`),
    INDEX `WalletFreezeLedger_freezeType_status_createdAt_idx`(`freezeType`, `status`, `createdAt`),
    INDEX `WalletFreezeLedger_relatedType_relatedId_status_idx`(`relatedType`, `relatedId`, `status`),
    INDEX `WalletFreezeLedger_operatedById_operatedAt_idx`(`operatedById`, `operatedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `PaymentRefund` (
    `id` VARCHAR(191) NOT NULL,
    `refundNo` VARCHAR(191) NOT NULL,
    `paymentId` VARCHAR(191) NOT NULL,
    `paymentNo` LONGTEXT NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `orderNo` LONGTEXT NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `amount` INTEGER NOT NULL,
    `provider` VARCHAR(191) NULL,
    `channelRefundNo` LONGTEXT NULL,
    `channelStatus` VARCHAR(191) NULL,
    `submittedAt` DATETIME(3) NULL,
    `succeededAt` DATETIME(3) NULL,
    `lastQueriedAt` DATETIME(3) NULL,
    `notifyReceivedAt` DATETIME(3) NULL,
    `refundFeeSnapshot` JSON NOT NULL,
    `commissionableAmount` INTEGER NULL,
    `commissionReviewStatus` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `reason` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `reviewRemark` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewedById` VARCHAR(191) NULL,
    `walletTransactionId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `PaymentRefund_refundNo_key`(`refundNo`),
    UNIQUE INDEX `PaymentRefund_walletTransactionId_key`(`walletTransactionId`),
    INDEX `PaymentRefund_paymentId_createdAt_idx`(`paymentId`, `createdAt`),
    INDEX `PaymentRefund_orderId_createdAt_idx`(`orderId`, `createdAt`),
    INDEX `PaymentRefund_accountId_status_createdAt_idx`(`accountId`, `status`, `createdAt`),
    INDEX `PaymentRefund_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `PaymentRefund_commissionReviewStatus_createdAt_idx`(`commissionReviewStatus`, `createdAt`),
    INDEX `PaymentRefund_provider_channelStatus_updatedAt_idx`(`provider`, `channelStatus`, `updatedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `BusinessOnlinePayment` (
    `id` VARCHAR(191) NOT NULL,
    `paymentNo` VARCHAR(191) NOT NULL,
    `businessType` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `provider` VARCHAR(191) NOT NULL,
    `amount` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `paymentParams` JSON NULL,
    `channelTransactionId` LONGTEXT NULL,
    `paidAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `BusinessOnlinePayment_paymentNo_key`(`paymentNo`),
    INDEX `BusinessOnlinePayment_businessType_businessId_createdAt_idx`(`businessType`, `businessId`, `createdAt`),
    INDEX `BusinessOnlinePayment_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `BusinessOnlinePayment_provider_status_createdAt_idx`(`provider`, `status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `BusinessOnlineRefund` (
    `id` VARCHAR(191) NOT NULL,
    `refundNo` VARCHAR(191) NOT NULL,
    `paymentId` VARCHAR(191) NOT NULL,
    `businessType` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `provider` VARCHAR(191) NOT NULL,
    `amount` INTEGER NOT NULL,
    `reason` LONGTEXT NOT NULL,
    `idempotencyKey` VARCHAR(191) NOT NULL,
    `metadata` JSON NULL,
    `reviewedById` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING_REVIEW',
    `channelRefundNo` LONGTEXT NULL,
    `failureCode` LONGTEXT NULL,
    `failureMessage` LONGTEXT NULL,
    `submittedAt` DATETIME(3) NULL,
    `succeededAt` DATETIME(3) NULL,
    `notifyReceivedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `BusinessOnlineRefund_refundNo_key`(`refundNo`),
    UNIQUE INDEX `BusinessOnlineRefund_idempotencyKey_key`(`idempotencyKey`),
    INDEX `BusinessOnlineRefund_paymentId_createdAt_idx`(`paymentId`, `createdAt`),
    INDEX `BusinessOnlineRefund_businessType_businessId_status_createdA_idx`(`businessType`, `businessId`, `status`, `createdAt`),
    INDEX `BusinessOnlineRefund_provider_status_createdAt_idx`(`provider`, `status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `OrderGuaranteeLedger` (
    `id` VARCHAR(191) NOT NULL,
    `guaranteeNo` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `orderNo` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `guaranteeType` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'frozen',
    `amount` INTEGER NOT NULL,
    `frozenAmount` INTEGER NOT NULL,
    `deductedAmount` INTEGER NOT NULL DEFAULT 0,
    `releasedAmount` INTEGER NOT NULL DEFAULT 0,
    `reason` LONGTEXT NOT NULL,
    `operationRemark` LONGTEXT NULL,
    `operatedAt` DATETIME(3) NULL,
    `operatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `OrderGuaranteeLedger_guaranteeNo_key`(`guaranteeNo`),
    INDEX `OrderGuaranteeLedger_orderId_createdAt_idx`(`orderId`, `createdAt`),
    INDEX `OrderGuaranteeLedger_orderNo_createdAt_idx`(`orderNo`, `createdAt`),
    INDEX `OrderGuaranteeLedger_accountId_status_createdAt_idx`(`accountId`, `status`, `createdAt`),
    INDEX `OrderGuaranteeLedger_guaranteeType_status_createdAt_idx`(`guaranteeType`, `status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `WalletWithdrawal` (
    `id` VARCHAR(191) NOT NULL,
    `withdrawalNo` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `amount` INTEGER NOT NULL,
    `accountType` LONGTEXT NOT NULL,
    `accountInfo` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `reviewRemark` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `WalletWithdrawal_withdrawalNo_key`(`withdrawalNo`),
    INDEX `WalletWithdrawal_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `WalletWithdrawal_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `WalletTransfer` (
    `id` VARCHAR(191) NOT NULL,
    `transferNo` VARCHAR(191) NOT NULL,
    `withdrawalId` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `provider` VARCHAR(191) NOT NULL DEFAULT 'wechat',
    `openId` LONGTEXT NOT NULL,
    `amount` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING_REVIEW',
    `channelBillNo` LONGTEXT NULL,
    `packageInfo` LONGTEXT NULL,
    `failureMessage` LONGTEXT NULL,
    `notifyReceivedAt` DATETIME(3) NULL,
    `succeededAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `WalletTransfer_transferNo_key`(`transferNo`),
    UNIQUE INDEX `WalletTransfer_withdrawalId_key`(`withdrawalId`),
    INDEX `WalletTransfer_accountId_status_createdAt_idx`(`accountId`, `status`, `createdAt`),
    INDEX `WalletTransfer_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `TransferProof` (
    `id` VARCHAR(191) NOT NULL,
    `paymentId` VARCHAR(191) NULL,
    `orderNo` LONGTEXT NOT NULL,
    `assetIds` JSON NOT NULL,
    `remark` LONGTEXT NULL,
    `reviewStatus` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `reviewRemark` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewedById` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `FulfillmentTask` (
    `id` VARCHAR(191) NOT NULL,
    `taskNo` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NULL,
    `cooperationServiceId` VARCHAR(191) NULL,
    `serviceWorkOrderId` VARCHAR(191) NULL,
    `hostingOwnerCarApplicationId` VARCHAR(191) NULL,
    `taskType` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `dueAt` DATETIME(3) NULL,
    `assigneeId` VARCHAR(191) NULL,
    `createdById` LONGTEXT NULL,
    `acceptedAt` DATETIME(3) NULL,
    `startedAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,
    `cancelledAt` DATETIME(3) NULL,
    `lastNote` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `FulfillmentTask_taskNo_key`(`taskNo`),
    INDEX `FulfillmentTask_orderId_taskType_idx`(`orderId`, `taskType`),
    INDEX `FulfillmentTask_hostingOwnerCarApplicationId_taskType_idx`(`hostingOwnerCarApplicationId`, `taskType`),
    INDEX `FulfillmentTask_serviceWorkOrderId_taskType_idx`(`serviceWorkOrderId`, `taskType`),
    INDEX `FulfillmentTask_assigneeId_status_updatedAt_idx`(`assigneeId`, `status`, `updatedAt`),
    UNIQUE INDEX `FulfillmentTask_cooperationServiceId_taskType_key`(`cooperationServiceId`, `taskType`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `FulfillmentTaskLog` (
    `id` VARCHAR(191) NOT NULL,
    `taskId` VARCHAR(191) NOT NULL,
    `action` LONGTEXT NOT NULL,
    `status` LONGTEXT NULL,
    `note` LONGTEXT NULL,
    `operatorId` LONGTEXT NULL,
    `operatorSource` VARCHAR(191) NULL,
    `previousStatus` LONGTEXT NULL,
    `nextStatus` LONGTEXT NULL,
    `completionSummary` LONGTEXT NULL,
    `attachmentCount` INTEGER NOT NULL DEFAULT 0,
    `sensitiveOverride` BOOLEAN NOT NULL DEFAULT false,
    `metadata` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `FulfillmentTaskLog_taskId_createdAt_idx`(`taskId`, `createdAt`),
    INDEX `FulfillmentTaskLog_operatorSource_createdAt_idx`(`operatorSource`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `FulfillmentTaskCompletionResult` (
    `id` VARCHAR(191) NOT NULL,
    `taskId` VARCHAR(191) NOT NULL,
    `taskType` VARCHAR(191) NOT NULL,
    `resultType` VARCHAR(191) NOT NULL DEFAULT 'normal',
    `status` VARCHAR(191) NOT NULL DEFAULT 'completed',
    `summary` LONGTEXT NULL,
    `costCents` INTEGER NOT NULL DEFAULT 0,
    `checklist` JSON NOT NULL,
    `metrics` JSON NOT NULL,
    `attachments` JSON NOT NULL,
    `issueReports` JSON NOT NULL,
    `assetIntake` JSON NULL,
    `createdById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `FulfillmentTaskCompletionResult_taskId_key`(`taskId`),
    INDEX `FulfillmentTaskCompletionResult_taskType_createdAt_idx`(`taskType`, `createdAt`),
    INDEX `FulfillmentTaskCompletionResult_createdById_createdAt_idx`(`createdById`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleAcceptance` (
    `id` VARCHAR(191) NOT NULL,
    `taskId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `content` JSON NOT NULL,
    `contentHash` LONGTEXT NULL,
    `createdById` LONGTEXT NOT NULL,
    `updatedById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `VehicleAcceptance_taskId_key`(`taskId`),
    INDEX `VehicleAcceptance_status_updatedAt_idx`(`status`, `updatedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationPartner` (
    `id` VARCHAR(191) NOT NULL,
    `partnerNo` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `entityType` LONGTEXT NOT NULL,
    `entityName` LONGTEXT NOT NULL,
    `contactName` LONGTEXT NOT NULL,
    `contactPhone` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `version` INTEGER NOT NULL DEFAULT 1,
    `remark` VARCHAR(191) NOT NULL DEFAULT '',
    `createdById` LONGTEXT NOT NULL,
    `updatedById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `storeScopeMode` VARCHAR(191) NOT NULL DEFAULT 'selected_stores',

    UNIQUE INDEX `CooperationPartner_partnerNo_key`(`partnerNo`),
    INDEX `CooperationPartner_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationPartnerAccountBinding` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `partnerId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdById` LONGTEXT NOT NULL,
    `updatedById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CooperationPartnerAccountBinding_accountId_key`(`accountId`),
    INDEX `CooperationPartnerAccountBinding_partnerId_status_idx`(`partnerId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationPartnerRole` (
    `id` VARCHAR(191) NOT NULL,
    `partnerId` VARCHAR(191) NOT NULL,
    `role` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `config` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CooperationPartnerRole_role_status_idx`(`role`, `status`),
    UNIQUE INDEX `CooperationPartnerRole_partnerId_role_key`(`partnerId`, `role`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationSettlementAccount` (
    `id` VARCHAR(191) NOT NULL,
    `partnerId` VARCHAR(191) NOT NULL,
    `accountType` LONGTEXT NOT NULL,
    `accountName` LONGTEXT NOT NULL,
    `accountNumber` LONGTEXT NOT NULL,
    `bankName` LONGTEXT NULL,
    `isDefault` BOOLEAN NOT NULL DEFAULT false,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CooperationSettlementAccount_partnerId_status_idx`(`partnerId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationPartnerServiceQuote` (
    `id` VARCHAR(191) NOT NULL,
    `partnerId` VARCHAR(191) NOT NULL,
    `serviceCatalogItemId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `storeScopeMode` VARCHAR(191) NOT NULL DEFAULT 'selected_stores',
    `storeIdsSnapshot` JSON NOT NULL,
    `priceCents` INTEGER NOT NULL,
    `pricingUnit` VARCHAR(191) NOT NULL DEFAULT 'per_service',
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `validFrom` DATETIME(3) NULL,
    `validTo` DATETIME(3) NULL,
    `submittedAt` DATETIME(3) NULL,
    `reviewedById` VARCHAR(191) NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewReason` LONGTEXT NULL,
    `createdById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CooperationPartnerServiceQuote_partnerId_status_updatedAt_idx`(`partnerId`, `status`, `updatedAt`),
    INDEX `CooperationPartnerServiceQuote_serviceCatalogItemId_status_v_idx`(`serviceCatalogItemId`, `status`, `validFrom`, `validTo`),
    UNIQUE INDEX `CooperationPartnerServiceQuote_partnerId_serviceCatalogItemI_key`(`partnerId`, `serviceCatalogItemId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationServiceInquiry` (
    `id` VARCHAR(191) NOT NULL,
    `inquiryNo` VARCHAR(191) NOT NULL,
    `businessType` VARCHAR(191) NOT NULL,
    `serviceType` VARCHAR(191) NOT NULL,
    `serviceName` LONGTEXT NOT NULL,
    `storeScopeMode` VARCHAR(191) NOT NULL DEFAULT 'selected_stores',
    `storeIds` JSON NOT NULL,
    `requirement` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'published',
    `responseDueAt` DATETIME(3) NULL,
    `selectionSnapshot` JSON NOT NULL,
    `selectedAt` DATETIME(3) NULL,
    `selectedById` LONGTEXT NULL,
    `createdById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CooperationServiceInquiry_inquiryNo_key`(`inquiryNo`),
    INDEX `CooperationInquiry_business_service_status_created_idx`(`businessType`, `serviceType`, `status`, `createdAt`),
    INDEX `CooperationServiceInquiry_status_responseDueAt_idx`(`status`, `responseDueAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationServiceInquiryResponse` (
    `id` VARCHAR(191) NOT NULL,
    `inquiryId` VARCHAR(191) NOT NULL,
    `partnerId` VARCHAR(191) NOT NULL,
    `priceCents` INTEGER NULL,
    `pricingUnit` VARCHAR(191) NOT NULL DEFAULT 'fixed',
    `note` VARCHAR(191) NOT NULL DEFAULT '',
    `status` VARCHAR(191) NOT NULL DEFAULT 'invited',
    `submittedById` LONGTEXT NULL,
    `submittedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CooperationInquiryResponse_partner_status_created_idx`(`partnerId`, `status`, `createdAt`),
    INDEX `CooperationInquiryResponse_inquiry_status_price_idx`(`inquiryId`, `status`, `priceCents`),
    UNIQUE INDEX `CooperationServiceInquiryResponse_inquiryId_partnerId_key`(`inquiryId`, `partnerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationProcurementOrder` (
    `id` VARCHAR(191) NOT NULL,
    `procurementNo` VARCHAR(191) NOT NULL,
    `inquiryId` VARCHAR(191) NOT NULL,
    `responseId` VARCHAR(191) NOT NULL,
    `partnerId` VARCHAR(191) NOT NULL,
    `businessType` VARCHAR(191) NOT NULL,
    `serviceType` VARCHAR(191) NOT NULL,
    `serviceName` LONGTEXT NOT NULL,
    `storeIds` JSON NOT NULL,
    `requirementSnapshot` JSON NOT NULL,
    `quotedCents` INTEGER NOT NULL,
    `pricingUnit` LONGTEXT NOT NULL,
    `quoteSnapshot` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending_fulfillment',
    `workOrderId` VARCHAR(191) NULL,
    `completionNote` LONGTEXT NULL,
    `evidenceAssetIds` JSON NOT NULL,
    `completedAt` DATETIME(3) NULL,
    `acceptanceSnapshot` JSON NULL,
    `acceptedAt` DATETIME(3) NULL,
    `acceptedById` LONGTEXT NULL,
    `createdById` LONGTEXT NOT NULL,
    `updatedById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CooperationProcurementOrder_procurementNo_key`(`procurementNo`),
    UNIQUE INDEX `CooperationProcurementOrder_inquiryId_key`(`inquiryId`),
    UNIQUE INDEX `CooperationProcurementOrder_responseId_key`(`responseId`),
    UNIQUE INDEX `CooperationProcurementOrder_workOrderId_key`(`workOrderId`),
    INDEX `CooperationProcurementOrder_partnerId_status_createdAt_idx`(`partnerId`, `status`, `createdAt`),
    INDEX `CooperationProcurementOrder_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `CooperationProcurementOrder_businessType_serviceType_status_idx`(`businessType`, `serviceType`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `DistributionChannelCode` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `partnerId` VARCHAR(191) NOT NULL,
    `basisPoints` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `version` INTEGER NOT NULL DEFAULT 1,
    `createdById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `DistributionChannelCode_code_key`(`code`),
    INDEX `DistributionChannelCode_partnerId_status_idx`(`partnerId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationResourceBinding` (
    `id` VARCHAR(191) NOT NULL,
    `partnerId` VARCHAR(191) NOT NULL,
    `resourceType` VARCHAR(191) NOT NULL,
    `resourceId` VARCHAR(191) NOT NULL,
    `relationRole` VARCHAR(191) NOT NULL,
    `basisPoints` INTEGER NULL,
    `config` JSON NOT NULL,
    `effectiveFrom` DATETIME(3) NULL,
    `effectiveTo` DATETIME(3) NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CooperationResourceBinding_resourceType_resourceId_status_idx`(`resourceType`, `resourceId`, `status`),
    UNIQUE INDEX `CooperationResourceBinding_partnerId_resourceType_resourceId_key`(`partnerId`, `resourceType`, `resourceId`, `relationRole`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleOperatingAssignment` (
    `id` VARCHAR(191) NOT NULL,
    `vehicleId` VARCHAR(191) NOT NULL,
    `partnerId` VARCHAR(191) NOT NULL,
    `basisPoints` INTEGER NULL,
    `config` JSON NOT NULL,
    `startedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `endedAt` DATETIME(3) NULL,
    `createdById` LONGTEXT NOT NULL,
    `endedById` LONGTEXT NULL,
    `reason` LONGTEXT NOT NULL,
    `endReason` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `VehicleOperatingAssignment_vehicleId_endedAt_idx`(`vehicleId`, `endedAt`),
    INDEX `VehicleOperatingAssignment_partnerId_endedAt_idx`(`partnerId`, `endedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationSupplierProduct` (
    `id` VARCHAR(191) NOT NULL,
    `partnerId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `serviceType` VARCHAR(191) NOT NULL,
    `businessType` VARCHAR(191) NOT NULL,
    `pricingUnit` LONGTEXT NOT NULL,
    `adultCostCents` INTEGER NOT NULL DEFAULT 0,
    `childCostCents` INTEGER NOT NULL DEFAULT 0,
    `fixedCostCents` INTEGER NOT NULL DEFAULT 0,
    `settlementMethod` VARCHAR(191) NOT NULL DEFAULT 'offline_bank_transfer',
    `assetIds` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `effectiveFrom` DATETIME(3) NULL,
    `effectiveTo` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CooperationSupplierProduct_businessType_serviceType_status_idx`(`businessType`, `serviceType`, `status`),
    INDEX `CooperationSupplierProduct_partnerId_status_idx`(`partnerId`, `status`),
    UNIQUE INDEX `CooperationSupplierProduct_partnerId_code_key`(`partnerId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `TourSupplierLine` (
    `id` VARCHAR(191) NOT NULL,
    `tourId` VARCHAR(191) NOT NULL,
    `supplierProductId` VARCHAR(191) NOT NULL,
    `role` VARCHAR(191) NOT NULL,
    `costRule` JSON NOT NULL,
    `basisPoints` INTEGER NULL,
    `effectiveFrom` DATETIME(3) NULL,
    `effectiveTo` DATETIME(3) NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `TourSupplierLine_tourId_status_idx`(`tourId`, `status`),
    INDEX `TourSupplierLine_supplierProductId_status_idx`(`supplierProductId`, `status`),
    UNIQUE INDEX `TourSupplierLine_tourId_supplierProductId_role_key`(`tourId`, `supplierProductId`, `role`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CampsiteSupplierLine` (
    `id` VARCHAR(191) NOT NULL,
    `campsiteId` VARCHAR(191) NOT NULL,
    `supplierProductId` VARCHAR(191) NOT NULL,
    `role` VARCHAR(191) NOT NULL,
    `costRule` JSON NOT NULL,
    `basisPoints` INTEGER NULL,
    `effectiveFrom` DATETIME(3) NULL,
    `effectiveTo` DATETIME(3) NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CampsiteSupplierLine_campsiteId_status_idx`(`campsiteId`, `status`),
    INDEX `CampsiteSupplierLine_supplierProductId_status_idx`(`supplierProductId`, `status`),
    UNIQUE INDEX `CampsiteSupplierLine_campsiteId_supplierProductId_role_key`(`campsiteId`, `supplierProductId`, `role`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `TourFeeCatalogItem` (
    `id` VARCHAR(191) NOT NULL,
    `tourId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `feeType` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `description` LONGTEXT NULL,
    `pricingUnit` LONGTEXT NOT NULL,
    `priceCents` INTEGER NOT NULL,
    `supplierProductId` VARCHAR(191) NULL,
    `excludeFromCommission` BOOLEAN NOT NULL DEFAULT false,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `effectiveFrom` DATETIME(3) NULL,
    `effectiveTo` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `TourFeeCatalogItem_tourId_feeType_status_idx`(`tourId`, `feeType`, `status`),
    INDEX `TourFeeCatalogItem_supplierProductId_status_idx`(`supplierProductId`, `status`),
    UNIQUE INDEX `TourFeeCatalogItem_tourId_code_key`(`tourId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ValueFee` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `description` LONGTEXT NULL,
    `businessLine` VARCHAR(191) NOT NULL,
    `feeType` VARCHAR(191) NOT NULL,
    `pricingUnit` LONGTEXT NOT NULL,
    `priceCents` INTEGER NOT NULL,
    `scopeType` VARCHAR(191) NOT NULL DEFAULT 'platform',
    `scope` JSON NOT NULL,
    `required` BOOLEAN NOT NULL DEFAULT false,
    `defaultSelected` BOOLEAN NOT NULL DEFAULT false,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `maxDays` INTEGER NULL,
    `sourceType` VARCHAR(191) NULL,
    `sourceId` VARCHAR(191) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdById` LONGTEXT NULL,
    `updatedById` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ValueFee_code_key`(`code`),
    INDEX `ValueFee_businessLine_feeType_status_idx`(`businessLine`, `feeType`, `status`),
    INDEX `ValueFee_scopeType_status_idx`(`scopeType`, `status`),
    INDEX `ValueFee_sourceType_sourceId_idx`(`sourceType`, `sourceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ValueFeeMigrationIssue` (
    `id` VARCHAR(191) NOT NULL,
    `sourceType` LONGTEXT NOT NULL,
    `sourceId` LONGTEXT NOT NULL,
    `reason` LONGTEXT NOT NULL,
    `payload` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationPartnerStore` (
    `partnerId` VARCHAR(191) NOT NULL,
    `storeId` VARCHAR(191) NOT NULL,

    INDEX `CooperationPartnerStore_storeId_idx`(`storeId`),
    PRIMARY KEY (`partnerId`, `storeId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationBusinessRule` (
    `id` VARCHAR(191) NOT NULL,
    `businessType` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,
    `name` LONGTEXT NOT NULL,
    `config` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `createdById` LONGTEXT NOT NULL,
    `approvedById` LONGTEXT NULL,
    `approvedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CooperationBusinessRule_businessType_status_createdAt_idx`(`businessType`, `status`, `createdAt`),
    UNIQUE INDEX `CooperationBusinessRule_businessType_version_key`(`businessType`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationServiceOrder` (
    `id` VARCHAR(191) NOT NULL,
    `serviceNo` VARCHAR(191) NOT NULL,
    `partnerId` VARCHAR(191) NOT NULL,
    `ruleId` VARCHAR(191) NULL,
    `quoteId` VARCHAR(191) NULL,
    `storeId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `version` INTEGER NOT NULL DEFAULT 1,
    `signerAccountId` VARCHAR(191) NULL,
    `assigneeId` VARCHAR(191) NULL,
    `authorizationRef` LONGTEXT NULL,
    `confirmedAt` DATETIME(3) NULL,
    `confirmedById` LONGTEXT NULL,
    `handoverAmountCents` INTEGER NULL,
    `handoverChargedAt` DATETIME(3) NULL,
    `source` VARCHAR(191) NOT NULL DEFAULT 'pc',
    `externalOrderNo` VARCHAR(191) NULL,
    `orderType` VARCHAR(191) NULL,
    `orderId` VARCHAR(191) NULL,
    `vehicleId` VARCHAR(191) NULL,
    `settlementDirection` LONGTEXT NULL,
    `vehicleName` LONGTEXT NOT NULL,
    `licensePlate` LONGTEXT NOT NULL,
    `vehicleType` LONGTEXT NOT NULL,
    `contactName` LONGTEXT NOT NULL,
    `contactPhone` LONGTEXT NOT NULL,
    `services` JSON NOT NULL,
    `expectedStartAt` DATETIME(3) NOT NULL,
    `expectedEndAt` DATETIME(3) NULL,
    `payer` JSON NOT NULL,
    `partnerSnapshot` JSON NOT NULL,
    `ruleSnapshot` JSON NOT NULL,
    `remark` VARCHAR(191) NOT NULL DEFAULT '',
    `serviceCode` VARCHAR(191) NULL,
    `serviceCatalogVersion` INTEGER NULL,
    `workOrderId` VARCHAR(191) NULL,
    `createdById` LONGTEXT NOT NULL,
    `updatedById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CooperationServiceOrder_serviceNo_key`(`serviceNo`),
    INDEX `CooperationServiceOrder_storeId_status_createdAt_idx`(`storeId`, `status`, `createdAt`),
    INDEX `CooperationServiceOrder_partnerId_createdAt_idx`(`partnerId`, `createdAt`),
    INDEX `CooperationServiceOrder_serviceCode_status_createdAt_idx`(`serviceCode`, `status`, `createdAt`),
    INDEX `CooperationServiceOrder_orderType_orderId_idx`(`orderType`, `orderId`),
    UNIQUE INDEX `CooperationServiceOrder_partnerId_source_externalOrderNo_key`(`partnerId`, `source`, `externalOrderNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ServiceCatalogItem` (
    `id` VARCHAR(191) NOT NULL,
    `serviceCode` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `category` VARCHAR(191) NOT NULL DEFAULT 'fulfillment',
    `businessLines` JSON NOT NULL,
    `requiresExecutor` BOOLEAN NOT NULL DEFAULT true,
    `customerVisible` BOOLEAN NOT NULL DEFAULT false,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `version` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ServiceCatalogItem_serviceCode_key`(`serviceCode`),
    INDEX `ServiceCatalogItem_category_status_idx`(`category`, `status`),
    INDEX `ServiceCatalogItem_customerVisible_status_idx`(`customerVisible`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ServicePackage` (
    `id` VARCHAR(191) NOT NULL,
    `packageNo` VARCHAR(191) NOT NULL,
    `serviceCode` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `storeScopeMode` VARCHAR(191) NOT NULL DEFAULT 'all_stores',
    `storeIds` JSON NOT NULL,
    `fixedAmountCents` INTEGER NOT NULL,
    `items` JSON NOT NULL,
    `standardMinutes` INTEGER NULL,
    `evidenceRules` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdById` LONGTEXT NOT NULL,
    `updatedById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ServicePackage_packageNo_key`(`packageNo`),
    INDEX `ServicePackage_serviceCode_status_version_idx`(`serviceCode`, `status`, `version`),
    INDEX `ServicePackage_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationPartnerServiceCapability` (
    `id` VARCHAR(191) NOT NULL,
    `partnerId` VARCHAR(191) NOT NULL,
    `serviceCatalogItemId` VARCHAR(191) NOT NULL,
    `storeScopeMode` VARCHAR(191) NOT NULL DEFAULT 'selected_stores',
    `configSnapshot` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `validFrom` DATETIME(3) NULL,
    `validTo` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CooperationPartnerServiceCapability_serviceCatalogItemId_sta_idx`(`serviceCatalogItemId`, `status`),
    INDEX `CooperationPartnerServiceCapability_partnerId_status_idx`(`partnerId`, `status`),
    UNIQUE INDEX `CooperationPartnerServiceCapability_partnerId_serviceCatalog_key`(`partnerId`, `serviceCatalogItemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationParkingInterval` (
    `id` VARCHAR(191) NOT NULL,
    `serviceId` VARCHAR(191) NOT NULL,
    `licensePlate` LONGTEXT NOT NULL,
    `storeId` VARCHAR(191) NOT NULL,
    `enteredAt` DATETIME(3) NOT NULL,
    `exitedAt` DATETIME(3) NULL,
    `entryRequestId` VARCHAR(191) NOT NULL,
    `exitRequestId` VARCHAR(191) NULL,
    `entryTaskId` VARCHAR(191) NOT NULL,
    `exitTaskId` VARCHAR(191) NULL,
    `enteredById` LONGTEXT NOT NULL,
    `exitedById` LONGTEXT NULL,
    `days` INTEGER NULL,
    `amountCents` INTEGER NULL,
    `dateDetails` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CooperationParkingInterval_serviceId_key`(`serviceId`),
    UNIQUE INDEX `CooperationParkingInterval_entryRequestId_key`(`entryRequestId`),
    UNIQUE INDEX `CooperationParkingInterval_exitRequestId_key`(`exitRequestId`),
    UNIQUE INDEX `CooperationParkingInterval_entryTaskId_key`(`entryTaskId`),
    UNIQUE INDEX `CooperationParkingInterval_exitTaskId_key`(`exitTaskId`),
    INDEX `CooperationParkingInterval_storeId_enteredAt_idx`(`storeId`, `enteredAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationBill` (
    `id` VARCHAR(191) NOT NULL,
    `billNo` VARCHAR(191) NOT NULL,
    `serviceId` VARCHAR(191) NOT NULL,
    `storeId` VARCHAR(191) NOT NULL,
    `grossCents` INTEGER NOT NULL,
    `waivedCents` INTEGER NOT NULL DEFAULT 0,
    `paidCents` INTEGER NOT NULL DEFAULT 0,
    `refundedCents` INTEGER NOT NULL DEFAULT 0,
    `reversedReceiptCents` INTEGER NOT NULL DEFAULT 0,
    `reversedWaiverCents` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 1,
    `disputed` BOOLEAN NOT NULL DEFAULT false,
    `disputeReason` LONGTEXT NULL,
    `snapshot` JSON NOT NULL,
    `createdById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CooperationBill_billNo_key`(`billNo`),
    UNIQUE INDEX `CooperationBill_serviceId_key`(`serviceId`),
    INDEX `CooperationBill_storeId_createdAt_idx`(`storeId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CooperationBillRequest` (
    `id` VARCHAR(191) NOT NULL,
    `billId` VARCHAR(191) NOT NULL,
    `kind` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `amountCents` INTEGER NOT NULL,
    `reason` LONGTEXT NOT NULL,
    `receiptReference` LONGTEXT NULL,
    `receivedAt` DATETIME(3) NULL,
    `sourceRequestId` VARCHAR(191) NULL,
    `assetIds` JSON NOT NULL,
    `submittedById` LONGTEXT NOT NULL,
    `reviewedById` LONGTEXT NULL,
    `reviewNote` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CooperationBillRequest_billId_createdAt_idx`(`billId`, `createdAt`),
    INDEX `CooperationBillRequest_sourceRequestId_idx`(`sourceRequestId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleAcceptanceRevision` (
    `id` VARCHAR(191) NOT NULL,
    `acceptanceId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,
    `content` JSON NOT NULL,
    `contentHash` LONGTEXT NOT NULL,
    `actorId` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `VehicleAcceptanceRevision_acceptanceId_version_key`(`acceptanceId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleAcceptanceSignature` (
    `id` VARCHAR(191) NOT NULL,
    `acceptanceId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,
    `contentHash` LONGTEXT NOT NULL,
    `role` VARCHAR(191) NOT NULL,
    `actorId` LONGTEXT NOT NULL,
    `strokes` JSON NOT NULL,
    `mode` VARCHAR(191) NOT NULL DEFAULT 'online',
    `paperId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `VehicleAcceptanceSignature_acceptanceId_version_role_key`(`acceptanceId`, `version`, `role`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleAcceptancePaper` (
    `id` VARCHAR(191) NOT NULL,
    `acceptanceId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,
    `contentHash` LONGTEXT NOT NULL,
    `roles` JSON NOT NULL,
    `assetIds` JSON NOT NULL,
    `signedAt` DATETIME(3) NOT NULL,
    `originalLocation` LONGTEXT NOT NULL,
    `pageCount` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `submittedById` LONGTEXT NOT NULL,
    `reviewedById` LONGTEXT NULL,
    `reviewNote` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `VehicleAcceptancePaper_acceptanceId_version_status_idx`(`acceptanceId`, `version`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `FileAsset` (
    `id` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(191) NOT NULL,
    `url` LONGTEXT NOT NULL,
    `path` LONGTEXT NOT NULL,
    `filename` LONGTEXT NOT NULL,
    `relativePath` LONGTEXT NULL,
    `mimeType` LONGTEXT NOT NULL,
    `size` INTEGER NOT NULL,
    `uploadedBy` LONGTEXT NULL,
    `storageProvider` VARCHAR(191) NOT NULL DEFAULT 'local',
    `mirrorStatus` VARCHAR(191) NOT NULL DEFAULT 'not_configured',
    `objectKey` LONGTEXT NULL,
    `folderId` VARCHAR(191) NULL,
    `uploadSessionId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `FileAsset_kind_createdAt_idx`(`kind`, `createdAt`),
    INDEX `FileAsset_mirrorStatus_createdAt_idx`(`mirrorStatus`, `createdAt`),
    INDEX `FileAsset_folderId_createdAt_idx`(`folderId`, `createdAt`),
    INDEX `FileAsset_uploadSessionId_createdAt_idx`(`uploadSessionId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `MediaUploadSession` (
    `id` VARCHAR(191) NOT NULL,
    `domain` LONGTEXT NOT NULL,
    `purpose` LONGTEXT NOT NULL,
    `visibility` LONGTEXT NOT NULL,
    `createdBy` VARCHAR(191) NOT NULL,
    `ownerType` LONGTEXT NULL,
    `ownerId` LONGTEXT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `expiresAt` DATETIME(3) NOT NULL,
    `boundAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `MediaUploadSession_status_expiresAt_idx`(`status`, `expiresAt`),
    INDEX `MediaUploadSession_createdBy_status_createdAt_idx`(`createdBy`, `status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `MediaAssetFolder` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `MediaAssetFolder_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `FileAssetReference` (
    `id` VARCHAR(191) NOT NULL,
    `assetId` VARCHAR(191) NOT NULL,
    `ownerType` VARCHAR(64) NOT NULL,
    `ownerId` VARCHAR(191) NOT NULL,
    `field` VARCHAR(128) NOT NULL,
    `purpose` VARCHAR(128) NOT NULL DEFAULT 'attachment',
    `sort` INTEGER NOT NULL DEFAULT 0,
    `visibility` VARCHAR(191) NOT NULL DEFAULT 'public',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `FileAssetReference_ownerType_ownerId_idx`(`ownerType`, `ownerId`),
    INDEX `FileAssetReference_ownerType_ownerId_field_sort_idx`(`ownerType`, `ownerId`, `field`, `sort`),
    UNIQUE INDEX `FileAssetReference_assetId_ownerType_ownerId_field_purpose_key`(`assetId`, `ownerType`, `ownerId`, `field`, `purpose`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `RentalRuleDocument` (
    `id` VARCHAR(191) NOT NULL,
    `productType` VARCHAR(191) NOT NULL,
    `version` LONGTEXT NOT NULL,
    `sections` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `RentalRuleDocument_productType_key`(`productType`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Contact` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `phone` LONGTEXT NOT NULL,
    `idCard` LONGTEXT NULL,
    `driverLicenseNo` LONGTEXT NOT NULL,
    `driverLicenseFront` LONGTEXT NOT NULL,
    `driverLicenseBack` LONGTEXT NOT NULL,
    `isDefault` BOOLEAN NOT NULL DEFAULT false,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Contact_accountId_updatedAt_idx`(`accountId`, `updatedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `AccountAddress` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `phone` LONGTEXT NOT NULL,
    `province` LONGTEXT NOT NULL,
    `city` LONGTEXT NOT NULL,
    `district` LONGTEXT NOT NULL,
    `detail` LONGTEXT NOT NULL,
    `tag` LONGTEXT NULL,
    `isDefault` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AccountAddress_accountId_updatedAt_idx`(`accountId`, `updatedAt`),
    INDEX `AccountAddress_accountId_createdAt_idx`(`accountId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Coupon` (
    `id` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `type` LONGTEXT NOT NULL,
    `couponKind` VARCHAR(191) NOT NULL DEFAULT 'amount_discount',
    `unit` VARCHAR(191) NOT NULL DEFAULT 'amount',
    `quantity` INTEGER NOT NULL DEFAULT 1,
    `amount` INTEGER NOT NULL,
    `minAmount` INTEGER NOT NULL DEFAULT 0,
    `scope` LONGTEXT NOT NULL,
    `description` LONGTEXT NULL,
    `stackRule` LONGTEXT NULL,
    `specialLimit` LONGTEXT NULL,
    `price` INTEGER NOT NULL DEFAULT 0,
    `stock` INTEGER NOT NULL DEFAULT 0,
    `limitPerUser` INTEGER NOT NULL DEFAULT 1,
    `claimedCount` INTEGER NOT NULL DEFAULT 0,
    `validFrom` DATETIME(3) NULL,
    `validTo` DATETIME(3) NULL,
    `badge` LONGTEXT NULL,
    `isNew` BOOLEAN NOT NULL DEFAULT false,
    `isVip` BOOLEAN NOT NULL DEFAULT false,
    `isHot` BOOLEAN NOT NULL DEFAULT false,
    `categoryCode` VARCHAR(191) NOT NULL,
    `categoryName` LONGTEXT NOT NULL,
    `applicableProducts` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Coupon_categoryCode_status_createdAt_idx`(`categoryCode`, `status`, `createdAt`),
    INDEX `Coupon_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `UserCoupon` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `couponId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'available',
    `remainingUnits` INTEGER NOT NULL DEFAULT 1,
    `reservedUnits` INTEGER NOT NULL DEFAULT 0,
    `claimedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `usedAt` DATETIME(3) NULL,
    `orderId` LONGTEXT NULL,
    `orderNo` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `UserCoupon_accountId_status_claimedAt_idx`(`accountId`, `status`, `claimedAt`),
    INDEX `UserCoupon_couponId_status_claimedAt_idx`(`couponId`, `status`, `claimedAt`),
    UNIQUE INDEX `UserCoupon_accountId_couponId_key`(`accountId`, `couponId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ContentPage` (
    `key` VARCHAR(191) NOT NULL,
    `title` LONGTEXT NOT NULL,
    `channel` VARCHAR(191) NOT NULL DEFAULT 'miniprogram',
    `description` LONGTEXT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `publishedVersionNo` INTEGER NULL,
    `publishedAt` DATETIME(3) NULL,
    `createdById` LONGTEXT NULL,
    `updatedById` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ContentPage_channel_status_idx`(`channel`, `status`),
    INDEX `ContentPage_status_updatedAt_idx`(`status`, `updatedAt`),
    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ContentPageBlock` (
    `pageKey` VARCHAR(191) NOT NULL,
    `blockId` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL DEFAULT '',
    `sort` INTEGER NOT NULL DEFAULT 0,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `config` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ContentPageBlock_pageKey_sort_idx`(`pageKey`, `sort`),
    INDEX `ContentPageBlock_type_enabled_idx`(`type`, `enabled`),
    PRIMARY KEY (`pageKey`, `blockId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ContentPageVersion` (
    `id` VARCHAR(191) NOT NULL,
    `pageKey` VARCHAR(191) NOT NULL,
    `versionNo` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'published',
    `sourceVersionNo` INTEGER NULL,
    `snapshot` JSON NOT NULL,
    `remark` LONGTEXT NULL,
    `createdById` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ContentPageVersion_pageKey_createdAt_idx`(`pageKey`, `createdAt`),
    UNIQUE INDEX `ContentPageVersion_pageKey_versionNo_key`(`pageKey`, `versionNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ContentPagePublication` (
    `id` VARCHAR(191) NOT NULL,
    `pageKey` VARCHAR(191) NOT NULL,
    `versionId` LONGTEXT NULL,
    `versionNo` INTEGER NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'published',
    `publishedById` LONGTEXT NULL,
    `publishedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `metadata` JSON NULL,

    UNIQUE INDEX `ContentPagePublication_pageKey_key`(`pageKey`),
    INDEX `ContentPagePublication_status_publishedAt_idx`(`status`, `publishedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `AgreementVersion` (
    `id` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `version` VARCHAR(191) NOT NULL,
    `title` LONGTEXT NOT NULL,
    `summary` LONGTEXT NULL,
    `content` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `effectiveAt` DATETIME(3) NULL,
    `publishedAt` DATETIME(3) NULL,
    `createdById` LONGTEXT NULL,
    `updatedById` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AgreementVersion_type_status_effectiveAt_idx`(`type`, `status`, `effectiveAt`),
    INDEX `AgreementVersion_status_updatedAt_idx`(`status`, `updatedAt`),
    UNIQUE INDEX `AgreementVersion_type_version_key`(`type`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `NotificationTemplate` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `channel` VARCHAR(191) NOT NULL DEFAULT 'in_app',
    `title` LONGTEXT NOT NULL,
    `content` LONGTEXT NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `NotificationTemplate_code_key`(`code`),
    INDEX `NotificationTemplate_type_active_sort_idx`(`type`, `active`, `sort`),
    INDEX `NotificationTemplate_channel_active_idx`(`channel`, `active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `NotificationMessage` (
    `id` VARCHAR(191) NOT NULL,
    `templateId` VARCHAR(191) NULL,
    `recipientAccountId` VARCHAR(191) NULL,
    `storeId` VARCHAR(191) NULL,
    `type` VARCHAR(191) NOT NULL,
    `channel` VARCHAR(191) NOT NULL DEFAULT 'in_app',
    `title` LONGTEXT NOT NULL,
    `content` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'sent',
    `readAt` DATETIME(3) NULL,
    `sentAt` DATETIME(3) NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `NotificationMessage_recipientAccountId_status_createdAt_idx`(`recipientAccountId`, `status`, `createdAt`),
    INDEX `NotificationMessage_recipientAccountId_readAt_createdAt_idx`(`recipientAccountId`, `readAt`, `createdAt`),
    INDEX `NotificationMessage_storeId_createdAt_idx`(`storeId`, `createdAt`),
    INDEX `NotificationMessage_type_status_createdAt_idx`(`type`, `status`, `createdAt`),
    INDEX `NotificationMessage_templateId_createdAt_idx`(`templateId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `HelpCategory` (
    `id` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `icon` VARCHAR(191) NOT NULL DEFAULT 'file-text',
    `sort` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `HelpCategory_active_sort_idx`(`active`, `sort`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `HelpArticle` (
    `id` VARCHAR(191) NOT NULL,
    `categoryId` VARCHAR(191) NOT NULL,
    `title` LONGTEXT NOT NULL,
    `summary` LONGTEXT NOT NULL,
    `richContent` JSON NOT NULL,
    `views` INTEGER NOT NULL DEFAULT 0,
    `helpful` INTEGER NOT NULL DEFAULT 0,
    `isHot` BOOLEAN NOT NULL DEFAULT false,
    `status` VARCHAR(191) NOT NULL DEFAULT 'published',
    `sort` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `HelpArticle_categoryId_status_sort_idx`(`categoryId`, `status`, `sort`),
    INDEX `HelpArticle_status_isHot_sort_idx`(`status`, `isHot`, `sort`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CommunityPost` (
    `id` VARCHAR(191) NOT NULL,
    `authorId` VARCHAR(191) NOT NULL,
    `type` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PUBLISHED',
    `title` LONGTEXT NOT NULL,
    `richContent` JSON NOT NULL,
    `images` JSON NOT NULL,
    `mediaStatus` VARCHAR(191) NOT NULL DEFAULT 'ready',
    `mediaOperationKey` VARCHAR(191) NULL,
    `tags` JSON NOT NULL,
    `location` LONGTEXT NULL,
    `relatedProduct` JSON NULL,
    `viewCount` INTEGER NOT NULL DEFAULT 0,
    `likeCount` INTEGER NOT NULL DEFAULT 0,
    `commentCount` INTEGER NOT NULL DEFAULT 0,
    `favoriteCount` INTEGER NOT NULL DEFAULT 0,
    `isFeatured` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CommunityPost_mediaOperationKey_key`(`mediaOperationKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CommunityTopic` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` LONGTEXT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CommunityTopic_name_key`(`name`),
    INDEX `CommunityTopic_active_sort_idx`(`active`, `sort`),
    INDEX `CommunityTopic_updatedAt_idx`(`updatedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CommunityRecommendation` (
    `id` VARCHAR(191) NOT NULL,
    `slot` VARCHAR(191) NOT NULL,
    `postId` VARCHAR(191) NOT NULL,
    `title` LONGTEXT NULL,
    `reason` LONGTEXT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `startsAt` DATETIME(3) NULL,
    `endsAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CommunityRecommendation_slot_active_sort_idx`(`slot`, `active`, `sort`),
    INDEX `CommunityRecommendation_postId_active_idx`(`postId`, `active`),
    UNIQUE INDEX `CommunityRecommendation_slot_postId_key`(`slot`, `postId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CommunityComment` (
    `id` VARCHAR(191) NOT NULL,
    `postId` VARCHAR(191) NOT NULL,
    `authorId` VARCHAR(191) NOT NULL,
    `parentId` VARCHAR(191) NULL,
    `content` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PUBLISHED',
    `likeCount` INTEGER NOT NULL DEFAULT 0,
    `reviewReason` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CommunityComment_postId_status_createdAt_idx`(`postId`, `status`, `createdAt`),
    INDEX `CommunityComment_authorId_status_createdAt_idx`(`authorId`, `status`, `createdAt`),
    INDEX `CommunityComment_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CommunityReport` (
    `id` VARCHAR(191) NOT NULL,
    `reporterId` VARCHAR(191) NOT NULL,
    `targetType` VARCHAR(191) NOT NULL,
    `targetId` VARCHAR(191) NOT NULL,
    `reason` LONGTEXT NOT NULL,
    `description` LONGTEXT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `handledAction` LONGTEXT NULL,
    `handledRemark` LONGTEXT NULL,
    `handledAt` DATETIME(3) NULL,
    `handledById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CommunityReport_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `CommunityReport_targetType_targetId_status_idx`(`targetType`, `targetId`, `status`),
    INDEX `CommunityReport_reporterId_targetType_targetId_status_idx`(`reporterId`, `targetType`, `targetId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `UserFeedbackTicket` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NULL,
    `source` VARCHAR(191) NOT NULL DEFAULT 'miniprogram',
    `category` VARCHAR(191) NOT NULL,
    `title` LONGTEXT NOT NULL,
    `content` LONGTEXT NOT NULL,
    `contactPhone` LONGTEXT NULL,
    `images` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `priority` VARCHAR(191) NOT NULL DEFAULT 'normal',
    `assigneeId` VARCHAR(191) NULL,
    `tags` JSON NOT NULL,
    `linkedOrderId` LONGTEXT NULL,
    `linkedVehicleId` LONGTEXT NULL,
    `linkedAftersaleId` LONGTEXT NULL,
    `firstResponseDueAt` DATETIME(3) NULL,
    `firstRespondedAt` DATETIME(3) NULL,
    `quickReplyId` LONGTEXT NULL,
    `handledById` LONGTEXT NULL,
    `handledAt` DATETIME(3) NULL,
    `handleRemark` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `UserFeedbackTicket_status_priority_createdAt_idx`(`status`, `priority`, `createdAt`),
    INDEX `UserFeedbackTicket_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `UserFeedbackTicket_category_status_createdAt_idx`(`category`, `status`, `createdAt`),
    INDEX `UserFeedbackTicket_assigneeId_status_updatedAt_idx`(`assigneeId`, `status`, `updatedAt`),
    INDEX `UserFeedbackTicket_firstResponseDueAt_status_idx`(`firstResponseDueAt`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CommunityPostLike` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `postId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CommunityPostLike_accountId_postId_key`(`accountId`, `postId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CommunityPostFavorite` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `postId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CommunityPostFavorite_accountId_postId_key`(`accountId`, `postId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ShareRecord` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `scene` VARCHAR(191) NOT NULL,
    `method` LONGTEXT NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `shareTime` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `viewCount` INTEGER NOT NULL DEFAULT 0,
    `conversionCount` INTEGER NOT NULL DEFAULT 0,

    INDEX `ShareRecord_accountId_shareTime_idx`(`accountId`, `shareTime`),
    INDEX `ShareRecord_scene_businessId_shareTime_idx`(`scene`, `businessId`, `shareTime`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ShareViewLog` (
    `id` VARCHAR(191) NOT NULL,
    `shareRecordId` VARCHAR(191) NOT NULL,
    `viewerAccountId` LONGTEXT NULL,
    `scene` LONGTEXT NOT NULL,
    `businessId` LONGTEXT NOT NULL,
    `shareFromId` VARCHAR(191) NOT NULL,
    `viewTime` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ShareViewLog_shareRecordId_viewTime_idx`(`shareRecordId`, `viewTime`),
    INDEX `ShareViewLog_shareFromId_viewTime_idx`(`shareFromId`, `viewTime`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ShareAchievementDefinition` (
    `id` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `description` LONGTEXT NOT NULL,
    `icon` LONGTEXT NOT NULL,
    `target` INTEGER NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `InviteRewardRule` (
    `id` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `triggerEvent` VARCHAR(191) NOT NULL,
    `rewardType` VARCHAR(191) NOT NULL DEFAULT 'cash',
    `rewardAmount` INTEGER NOT NULL DEFAULT 0,
    `couponId` VARCHAR(191) NULL,
    `startsAt` DATETIME(3) NULL,
    `endsAt` DATETIME(3) NULL,
    `audienceType` VARCHAR(191) NOT NULL DEFAULT 'all',
    `channelParams` JSON NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `limitPerInviter` INTEGER NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `InviteRewardRule_triggerEvent_active_sort_idx`(`triggerEvent`, `active`, `sort`),
    INDEX `InviteRewardRule_couponId_idx`(`couponId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `InviteRewardLedger` (
    `id` VARCHAR(191) NOT NULL,
    `inviterAccountId` VARCHAR(191) NOT NULL,
    `invitedAccountId` VARCHAR(191) NOT NULL,
    `rewardAmount` INTEGER NOT NULL DEFAULT 0,
    `rewardStatus` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `rewardSource` VARCHAR(191) NOT NULL DEFAULT 'register',
    `rewardType` VARCHAR(191) NOT NULL DEFAULT 'cash',
    `ruleId` LONGTEXT NULL,
    `couponId` LONGTEXT NULL,
    `orderId` VARCHAR(191) NULL,
    `orderNo` LONGTEXT NULL,
    `settledAt` DATETIME(3) NULL,
    `riskStatus` VARCHAR(191) NOT NULL DEFAULT 'clear',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `InviteRewardLedger_inviterAccountId_createdAt_idx`(`inviterAccountId`, `createdAt`),
    INDEX `InviteRewardLedger_rewardSource_rewardStatus_createdAt_idx`(`rewardSource`, `rewardStatus`, `createdAt`),
    INDEX `InviteRewardLedger_orderId_idx`(`orderId`),
    UNIQUE INDEX `InviteRewardLedger_invitedAccountId_rewardSource_key`(`invitedAccountId`, `rewardSource`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `InviteRewardRecovery` (
    `id` VARCHAR(191) NOT NULL,
    `rewardLedgerId` VARCHAR(191) NOT NULL,
    `orderType` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `orderNo` LONGTEXT NOT NULL,
    `refundReference` VARCHAR(191) NOT NULL,
    `refundAmountCents` INTEGER NOT NULL,
    `orderPaidAmountCents` INTEGER NOT NULL,
    `rewardGrantedAmountCents` INTEGER NOT NULL,
    `recoverableAmountCents` INTEGER NOT NULL,
    `recoveredAmountCents` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending_recovery',
    `walletTransactionId` VARCHAR(191) NULL,
    `reason` LONGTEXT NOT NULL,
    `createdById` LONGTEXT NULL,
    `reviewedById` LONGTEXT NULL,
    `recoveredAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `InviteRewardRecovery_walletTransactionId_key`(`walletTransactionId`),
    INDEX `InviteRewardRecovery_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `InviteRewardRecovery_orderType_orderId_idx`(`orderType`, `orderId`),
    INDEX `InviteRewardRecovery_rewardLedgerId_createdAt_idx`(`rewardLedgerId`, `createdAt`),
    UNIQUE INDEX `InviteRewardRecovery_rewardLedgerId_refundReference_key`(`rewardLedgerId`, `refundReference`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CommissionPlan` (
    `id` VARCHAR(191) NOT NULL,
    `planNo` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,
    `businessType` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `effectiveFrom` DATETIME(3) NULL,
    `effectiveTo` DATETIME(3) NULL,
    `basisType` LONGTEXT NOT NULL,
    `participants` JSON NOT NULL,
    `applicableFeeTypes` JSON NOT NULL,
    `excludedFeeTypes` JSON NOT NULL,
    `settlementTrigger` LONGTEXT NOT NULL,
    `settlementCycle` LONGTEXT NOT NULL,
    `refundAdjustmentRule` LONGTEXT NOT NULL,
    `snapshot` JSON NOT NULL,
    `createdById` LONGTEXT NOT NULL,
    `approvedById` LONGTEXT NULL,
    `approvedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CommissionPlan_businessType_status_effectiveFrom_idx`(`businessType`, `status`, `effectiveFrom`),
    UNIQUE INDEX `CommissionPlan_planNo_version_key`(`planNo`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CommissionPlanScope` (
    `id` VARCHAR(191) NOT NULL,
    `planId` VARCHAR(191) NOT NULL,
    `resourceType` VARCHAR(191) NOT NULL,
    `resourceId` VARCHAR(191) NULL,
    `role` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CommissionPlanScope_resourceType_resourceId_idx`(`resourceType`, `resourceId`),
    INDEX `CommissionPlanScope_planId_idx`(`planId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CommissionFeeRule` (
    `id` VARCHAR(191) NOT NULL,
    `resourceType` VARCHAR(191) NOT NULL,
    `resourceId` VARCHAR(191) NOT NULL,
    `feeType` VARCHAR(191) NOT NULL,
    `excludeFromCommission` BOOLEAN NOT NULL DEFAULT false,
    `version` INTEGER NOT NULL DEFAULT 1,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `createdById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CommissionFeeRule_resourceType_resourceId_status_idx`(`resourceType`, `resourceId`, `status`),
    UNIQUE INDEX `CommissionFeeRule_resourceType_resourceId_feeType_key`(`resourceType`, `resourceId`, `feeType`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CommissionAllocation` (
    `id` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `orderNo` LONGTEXT NULL,
    `planId` VARCHAR(191) NOT NULL,
    `planVersion` INTEGER NOT NULL,
    `partyId` VARCHAR(191) NOT NULL,
    `partyRole` VARCHAR(191) NOT NULL,
    `basisCents` INTEGER NOT NULL,
    `basisPoints` INTEGER NOT NULL,
    `amountCents` INTEGER NOT NULL,
    `adjustmentCents` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(191) NOT NULL DEFAULT 'estimated',
    `feeSnapshot` JSON NOT NULL,
    `planSnapshot` JSON NOT NULL,
    `attributionSnapshot` JSON NULL,
    `settledAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `settlementBatchId` VARCHAR(191) NULL,

    INDEX `CommissionAllocation_partyId_status_createdAt_idx`(`partyId`, `status`, `createdAt`),
    INDEX `CommissionAllocation_orderId_createdAt_idx`(`orderId`, `createdAt`),
    INDEX `CommissionAllocation_planId_planVersion_idx`(`planId`, `planVersion`),
    INDEX `CommissionAllocation_settlementBatchId_idx`(`settlementBatchId`),
    UNIQUE INDEX `CommissionAllocation_orderId_partyId_partyRole_key`(`orderId`, `partyId`, `partyRole`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CommissionSettlementBatch` (
    `id` VARCHAR(191) NOT NULL,
    `statementNo` VARCHAR(191) NOT NULL,
    `partyId` VARCHAR(191) NOT NULL,
    `partyRole` VARCHAR(191) NOT NULL,
    `periodFrom` DATETIME(3) NULL,
    `periodTo` DATETIME(3) NULL,
    `totalCents` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `createdById` LONGTEXT NOT NULL,
    `reviewedById` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `paymentReference` LONGTEXT NULL,
    `settlementAccountId` VARCHAR(191) NULL,
    `paymentProofAssetIds` JSON NOT NULL,
    `paidAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CommissionSettlementBatch_statementNo_key`(`statementNo`),
    INDEX `CommissionSettlementBatch_partyId_partyRole_status_createdAt_idx`(`partyId`, `partyRole`, `status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CommissionAdjustment` (
    `id` VARCHAR(191) NOT NULL,
    `allocationId` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `kind` LONGTEXT NOT NULL,
    `amountCents` INTEGER NOT NULL,
    `reason` LONGTEXT NOT NULL,
    `sourceReference` VARCHAR(191) NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `submittedById` LONGTEXT NOT NULL,
    `reviewedById` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CommissionAdjustment_allocationId_status_idx`(`allocationId`, `status`),
    INDEX `CommissionAdjustment_orderId_createdAt_idx`(`orderId`, `createdAt`),
    UNIQUE INDEX `CommissionAdjustment_allocationId_sourceReference_key`(`allocationId`, `sourceReference`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SupplierSettlement` (
    `id` VARCHAR(191) NOT NULL,
    `subjectId` VARCHAR(191) NOT NULL,
    `subjectType` LONGTEXT NOT NULL,
    `sourceType` VARCHAR(191) NOT NULL,
    `sourceId` VARCHAR(191) NOT NULL,
    `sourceNo` LONGTEXT NULL,
    `quotedCents` INTEGER NULL,
    `approvedCents` INTEGER NOT NULL,
    `paidCents` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `privateCostSnapshot` JSON NOT NULL,
    `proofAssetIds` JSON NOT NULL,
    `createdById` LONGTEXT NOT NULL,
    `reviewedById` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `paidAt` DATETIME(3) NULL,
    `paymentReference` LONGTEXT NULL,
    `paymentProofAssetIds` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `batchId` VARCHAR(191) NULL,

    INDEX `SupplierSettlement_subjectId_status_createdAt_idx`(`subjectId`, `status`, `createdAt`),
    INDEX `SupplierSettlement_sourceType_sourceId_idx`(`sourceType`, `sourceId`),
    UNIQUE INDEX `SupplierSettlement_subjectId_sourceType_sourceId_key`(`subjectId`, `sourceType`, `sourceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SupplierSettlementCredit` (
    `id` VARCHAR(191) NOT NULL,
    `settlementId` VARCHAR(191) NOT NULL,
    `reference` VARCHAR(191) NOT NULL,
    `amountCents` INTEGER NOT NULL,
    `reason` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `createdById` LONGTEXT NOT NULL,
    `reviewedById` LONGTEXT NULL,
    `reviewReason` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SupplierSettlementCredit_settlementId_status_idx`(`settlementId`, `status`),
    UNIQUE INDEX `SupplierSettlementCredit_settlementId_reference_key`(`settlementId`, `reference`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SupplierSettlementRecovery` (
    `id` VARCHAR(191) NOT NULL,
    `settlementId` VARCHAR(191) NOT NULL,
    `reference` VARCHAR(191) NOT NULL,
    `amountCents` INTEGER NOT NULL,
    `receivedAt` DATETIME(3) NOT NULL,
    `proofAssetId` VARCHAR(191) NOT NULL,
    `remark` LONGTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `createdById` LONGTEXT NOT NULL,
    `reviewedById` LONGTEXT NULL,
    `reviewReason` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `SupplierSettlementRecovery_proofAssetId_key`(`proofAssetId`),
    INDEX `SupplierSettlementRecovery_settlementId_status_idx`(`settlementId`, `status`),
    UNIQUE INDEX `SupplierSettlementRecovery_settlementId_reference_key`(`settlementId`, `reference`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SettlementBatch` (
    `id` VARCHAR(191) NOT NULL,
    `batchNo` VARCHAR(191) NOT NULL,
    `batchType` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `totalCents` INTEGER NOT NULL DEFAULT 0,
    `createdById` LONGTEXT NOT NULL,
    `reviewedById` LONGTEXT NULL,
    `reviewedAt` DATETIME(3) NULL,
    `paymentReference` LONGTEXT NULL,
    `settlementAccountId` VARCHAR(191) NULL,
    `paymentProofAssetIds` JSON NOT NULL,
    `paidAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SettlementBatch_batchNo_key`(`batchNo`),
    INDEX `SettlementBatch_batchType_status_createdAt_idx`(`batchType`, `status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ServiceWorkOrder` (
    `id` VARCHAR(191) NOT NULL,
    `workOrderNo` VARCHAR(191) NOT NULL,
    `serviceType` VARCHAR(191) NOT NULL,
    `serviceCode` VARCHAR(191) NULL,
    `vehicleId` VARCHAR(191) NULL,
    `storeId` LONGTEXT NULL,
    `sourceId` VARCHAR(191) NULL,
    `sourceType` VARCHAR(191) NULL DEFAULT 'manual',
    `sourceNo` LONGTEXT NULL,
    `serviceCatalogVersion` INTEGER NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'published',
    `publishedAmountCents` INTEGER NOT NULL,
    `executorAmountCents` INTEGER NOT NULL,
    `platformFeeCents` INTEGER NOT NULL DEFAULT 0,
    `materialAmountCents` INTEGER NOT NULL DEFAULT 0,
    `feeSnapshot` JSON NOT NULL,
    `assigneeId` VARCHAR(191) NULL,
    `executorDirectoryId` VARCHAR(191) NULL,
    `commissionSnapshot` JSON NULL,
    `acceptedAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,
    `acceptedById` LONGTEXT NULL,
    `evidence` JSON NOT NULL,
    `requirementSnapshot` JSON NOT NULL,
    `createdById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `incidentReportId` VARCHAR(191) NULL,
    `executorSnapshot` JSON NULL,
    `acceptanceSnapshot` JSON NULL,

    UNIQUE INDEX `ServiceWorkOrder_workOrderNo_key`(`workOrderNo`),
    INDEX `ServiceWorkOrder_serviceType_status_createdAt_idx`(`serviceType`, `status`, `createdAt`),
    INDEX `ServiceWorkOrder_assigneeId_status_createdAt_idx`(`assigneeId`, `status`, `createdAt`),
    INDEX `ServiceWorkOrder_executorDirectoryId_status_createdAt_idx`(`executorDirectoryId`, `status`, `createdAt`),
    INDEX `ServiceWorkOrder_vehicleId_createdAt_idx`(`vehicleId`, `createdAt`),
    INDEX `ServiceWorkOrder_sourceType_sourceId_idx`(`sourceType`, `sourceId`),
    INDEX `ServiceWorkOrder_serviceCode_status_createdAt_idx`(`serviceCode`, `status`, `createdAt`),
    INDEX `ServiceWorkOrder_incidentReportId_createdAt_idx`(`incidentReportId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ServiceExecutorDirectory` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `subjectType` VARCHAR(191) NOT NULL DEFAULT 'account',
    `accountId` VARCHAR(191) NULL,
    `partnerId` VARCHAR(191) NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `remark` VARCHAR(191) NOT NULL DEFAULT '',
    `createdById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ServiceExecutorDirectory_status_name_idx`(`status`, `name`),
    INDEX `ServiceExecutorDirectory_accountId_status_idx`(`accountId`, `status`),
    INDEX `ServiceExecutorDirectory_partnerId_status_idx`(`partnerId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ServiceExecutorDirectoryType` (
    `executorDirectoryId` VARCHAR(191) NOT NULL,
    `serviceCatalogItemId` VARCHAR(191) NOT NULL,

    INDEX `ServiceExecutorDirectoryType_serviceCatalogItemId_idx`(`serviceCatalogItemId`),
    PRIMARY KEY (`executorDirectoryId`, `serviceCatalogItemId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ServiceExecutorDirectoryStore` (
    `executorDirectoryId` VARCHAR(191) NOT NULL,
    `storeId` VARCHAR(191) NOT NULL,

    INDEX `ServiceExecutorDirectoryStore_storeId_idx`(`storeId`),
    PRIMARY KEY (`executorDirectoryId`, `storeId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `RatingReview` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `targetId` LONGTEXT NOT NULL,
    `targetName` LONGTEXT NOT NULL,
    `rating` INTEGER NOT NULL,
    `content` LONGTEXT NOT NULL,
    `images` JSON NOT NULL,
    `tags` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PUBLISHED',
    `rewardPoints` INTEGER NOT NULL DEFAULT 0,
    `replyContent` LONGTEXT NULL,
    `replyCreatedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `RatingReview_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `RatingReview_orderId_idx`(`orderId`),
    INDEX `RatingReview_type_createdAt_idx`(`type`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CommunityFollow` (
    `id` VARCHAR(191) NOT NULL,
    `followerId` VARCHAR(191) NOT NULL,
    `followingId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CommunityFollow_followerId_followingId_key`(`followerId`, `followingId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `StaticParkingPlan` (
    `parkingType` VARCHAR(191) NOT NULL DEFAULT 'outdoor',
    `vehicleType` VARCHAR(191) NOT NULL DEFAULT '房车',
    `months` INTEGER NOT NULL DEFAULT 1,
    `packageFee` INTEGER NOT NULL,
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `benefits` JSON NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `StaticParkingPlan_code_key`(`code`),
    UNIQUE INDEX `StaticParkingPlan_parkingType_vehicleType_months_key`(`parkingType`, `vehicleType`, `months`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `StaticParkingApplication` (
    `storeId` VARCHAR(191) NULL,
    `ownerName` LONGTEXT NULL,
    `contactPhone` LONGTEXT NULL,
    `licensePlate` LONGTEXT NULL,
    `vehicleName` LONGTEXT NULL,
    `parkingType` LONGTEXT NULL,
    `assigneeId` LONGTEXT NULL,
    `id` VARCHAR(191) NOT NULL,
    `applicationNo` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `planId` VARCHAR(191) NOT NULL,
    `months` INTEGER NOT NULL,
    `totalFee` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING_REVIEW',
    `paymentStatus` VARCHAR(191) NOT NULL DEFAULT 'UNPAID',
    `contractNo` LONGTEXT NULL,
    `startAt` DATETIME(3) NULL,
    `endAt` DATETIME(3) NULL,
    `nextRenewalAt` DATETIME(3) NULL,
    `reminderSentAt` DATETIME(3) NULL,
    `refundStatus` VARCHAR(191) NOT NULL DEFAULT 'NONE',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `StaticParkingApplication_applicationNo_key`(`applicationNo`),
    INDEX `StaticParkingApplication_accountId_status_idx`(`accountId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `StaticParkingPayment` (
    `id` VARCHAR(191) NOT NULL,
    `applicationId` VARCHAR(191) NOT NULL,
    `amount` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
    `transactionNo` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `StaticParkingReview` (
    `id` VARCHAR(191) NOT NULL,
    `applicationId` VARCHAR(191) NOT NULL,
    `reviewerId` LONGTEXT NOT NULL,
    `decision` LONGTEXT NOT NULL,
    `remark` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `StaticParkingRenewal` (
    `id` VARCHAR(191) NOT NULL,
    `applicationId` VARCHAR(191) NOT NULL,
    `months` INTEGER NOT NULL,
    `amount` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `idempotencyKey` VARCHAR(191) NULL,

    UNIQUE INDEX `StaticParkingRenewal_idempotencyKey_key`(`idempotencyKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `StaticParkingRefund` (
    `id` VARCHAR(191) NOT NULL,
    `applicationId` VARCHAR(191) NOT NULL,
    `amount` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
    `reason` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `idempotencyKey` VARCHAR(191) NULL,

    UNIQUE INDEX `StaticParkingRefund_idempotencyKey_key`(`idempotencyKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `StaticParkingVehicle` (
    `libraryVehicleId` VARCHAR(191) NULL,
    `id` VARCHAR(191) NOT NULL,
    `applicationId` VARCHAR(191) NOT NULL,
    `licensePlate` LONGTEXT NOT NULL,
    `vehicleName` LONGTEXT NOT NULL,
    `mileage` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'parked',
    `checkedInAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `checkedOutAt` DATETIME(3) NULL,
    `inspectorId` LONGTEXT NOT NULL,

    UNIQUE INDEX `StaticParkingVehicle_applicationId_key`(`applicationId`),
    INDEX `StaticParkingVehicle_libraryVehicleId_idx`(`libraryVehicleId`),
    INDEX `StaticParkingVehicle_status_checkedInAt_idx`(`status`, `checkedInAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `StaticParkingRecord` (
    `id` VARCHAR(191) NOT NULL,
    `vehicleId` VARCHAR(191) NOT NULL,
    `kind` LONGTEXT NOT NULL,
    `category` LONGTEXT NOT NULL,
    `description` LONGTEXT NOT NULL,
    `occurredAt` DATETIME(3) NOT NULL,
    `media` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'completed',
    `authorId` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StaticParkingRecord_vehicleId_occurredAt_idx`(`vehicleId`, `occurredAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `StaticParkingRecordUpdate` (
    `id` VARCHAR(191) NOT NULL,
    `recordId` VARCHAR(191) NOT NULL,
    `status` LONGTEXT NOT NULL,
    `description` LONGTEXT NOT NULL,
    `media` JSON NOT NULL,
    `authorId` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StaticParkingRecordUpdate_recordId_createdAt_idx`(`recordId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ElectronicContract` (
    `id` VARCHAR(191) NOT NULL,
    `businessType` VARCHAR(191) NOT NULL,
    `businessId` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `storeId` VARCHAR(191) NOT NULL,
    `templateId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,
    `title` LONGTEXT NOT NULL,
    `html` LONGTEXT NOT NULL,
    `contentHash` LONGTEXT NOT NULL,
    `signers` JSON NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `environment` VARCHAR(191) NOT NULL DEFAULT 'sandbox',
    `applyNo` VARCHAR(191) NULL,
    `errorCode` LONGTEXT NULL,
    `archiveStatus` VARCHAR(191) NOT NULL DEFAULT 'pending',
    `archiveAssetId` LONGTEXT NULL,
    `archiveHash` LONGTEXT NULL,
    `evidenceAssetId` LONGTEXT NULL,
    `evidenceHash` LONGTEXT NULL,
    `leaseUntil` DATETIME(3) NULL,
    `createdBy` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ElectronicContract_applyNo_key`(`applyNo`),
    INDEX `ElectronicContract_accountId_createdAt_idx`(`accountId`, `createdAt`),
    INDEX `ElectronicContract_status_updatedAt_idx`(`status`, `updatedAt`),
    UNIQUE INDEX `ElectronicContract_business_version_key`(`businessType`, `businessId`, `templateId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ElectronicContractEvent` (
    `id` VARCHAR(191) NOT NULL,
    `contractId` VARCHAR(191) NOT NULL,
    `eventKey` VARCHAR(191) NOT NULL,
    `kind` LONGTEXT NOT NULL,
    `processed` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `ElectronicContractEvent_eventKey_key`(`eventKey`),
    INDEX `ElectronicContractEvent_processed_createdAt_idx`(`processed`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `VehicleRentalPriceRule` (
    `id` VARCHAR(191) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `kind` VARCHAR(191) NOT NULL,
    `amountCents` INTEGER NOT NULL,
    `priority` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 1,
    `startDate` VARCHAR(191) NOT NULL,
    `endDate` VARCHAR(191) NOT NULL,
    `cityId` VARCHAR(191) NULL,
    `vehicleIds` JSON NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `reason` LONGTEXT NOT NULL,
    `createdById` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `VehicleRentalPriceRule_kind_active_startDate_endDate_idx`(`kind`, `active`, `startDate`, `endDate`),
    INDEX `VehicleRentalPriceRule_cityId_active_idx`(`cityId`, `active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `RuntimeLock` (
    `key` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- AddForeignKey
ALTER TABLE `Account` ADD CONSTRAINT `Account_avatarAssetId_fkey` FOREIGN KEY (`avatarAssetId`) REFERENCES `FileAsset`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Account` ADD CONSTRAINT `Account_adminStoreId_fkey` FOREIGN KEY (`adminStoreId`) REFERENCES `Store`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Account` ADD CONSTRAINT `Account_memberPackageId_fkey` FOREIGN KEY (`memberPackageId`) REFERENCES `MembershipPackage`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Account` ADD CONSTRAINT `Account_referredById_fkey` FOREIGN KEY (`referredById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerIdentity` ADD CONSTRAINT `CustomerIdentity_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Conversation` ADD CONSTRAINT `Conversation_customerIdentityId_fkey` FOREIGN KEY (`customerIdentityId`) REFERENCES `CustomerIdentity`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Conversation` ADD CONSTRAINT `Conversation_linkedOrderId_fkey` FOREIGN KEY (`linkedOrderId`) REFERENCES `Order`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Conversation` ADD CONSTRAINT `Conversation_closedById_fkey` FOREIGN KEY (`closedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConversationMessage` ADD CONSTRAINT `ConversationMessage_conversationId_fkey` FOREIGN KEY (`conversationId`) REFERENCES `Conversation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConversationMessage` ADD CONSTRAINT `ConversationMessage_authorAccountId_fkey` FOREIGN KEY (`authorAccountId`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Inquiry` ADD CONSTRAINT `Inquiry_conversationId_fkey` FOREIGN KEY (`conversationId`) REFERENCES `Conversation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Inquiry` ADD CONSTRAINT `Inquiry_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ChannelReconciliationDifference` ADD CONSTRAINT `ChannelReconciliationDifference_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `ChannelReconciliationBatch`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MembershipPackageBenefit` ADD CONSTRAINT `MembershipPackageBenefit_packageId_fkey` FOREIGN KEY (`packageId`) REFERENCES `MembershipPackage`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MembershipPackageBenefit` ADD CONSTRAINT `MembershipPackageBenefit_benefitId_fkey` FOREIGN KEY (`benefitId`) REFERENCES `MembershipBenefit`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MembershipEntitlement` ADD CONSTRAINT `MembershipEntitlement_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MembershipEntitlement` ADD CONSTRAINT `MembershipEntitlement_benefitId_fkey` FOREIGN KEY (`benefitId`) REFERENCES `MembershipBenefit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MembershipEntitlement` ADD CONSTRAINT `MembershipEntitlement_packageId_fkey` FOREIGN KEY (`packageId`) REFERENCES `MembershipPackage`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MembershipEntitlementEvent` ADD CONSTRAINT `MembershipEntitlementEvent_entitlementId_fkey` FOREIGN KEY (`entitlementId`) REFERENCES `MembershipEntitlement`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MembershipEntitlementEvent` ADD CONSTRAINT `MembershipEntitlementEvent_operatorId_fkey` FOREIGN KEY (`operatorId`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MembershipOrder` ADD CONSTRAINT `MembershipOrder_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MembershipOrder` ADD CONSTRAINT `MembershipOrder_packageId_fkey` FOREIGN KEY (`packageId`) REFERENCES `MembershipPackage`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MembershipRefund` ADD CONSTRAINT `MembershipRefund_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `MembershipOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MembershipRefund` ADD CONSTRAINT `MembershipRefund_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MembershipRefund` ADD CONSTRAINT `MembershipRefund_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MembershipGrowthLedger` ADD CONSTRAINT `MembershipGrowthLedger_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MembershipGrowthLedger` ADD CONSTRAINT `MembershipGrowthLedger_operatorId_fkey` FOREIGN KEY (`operatorId`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SpecialOfferProduct` ADD CONSTRAINT `SpecialOfferProduct_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SpecialOfferProduct` ADD CONSTRAINT `SpecialOfferProduct_pickupStoreId_fkey` FOREIGN KEY (`pickupStoreId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SpecialOfferProduct` ADD CONSTRAINT `SpecialOfferProduct_returnStoreId_fkey` FOREIGN KEY (`returnStoreId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Session` ADD CONSTRAINT `Session_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DriverLicense` ADD CONSTRAINT `DriverLicense_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Campsite` ADD CONSTRAINT `Campsite_cityId_fkey` FOREIGN KEY (`cityId`) REFERENCES `City`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CampsiteSiteType` ADD CONSTRAINT `CampsiteSiteType_campsiteId_fkey` FOREIGN KEY (`campsiteId`) REFERENCES `Campsite`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CampsiteBooking` ADD CONSTRAINT `CampsiteBooking_campsiteId_fkey` FOREIGN KEY (`campsiteId`) REFERENCES `Campsite`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CampsiteBooking` ADD CONSTRAINT `CampsiteBooking_siteTypeId_fkey` FOREIGN KEY (`siteTypeId`) REFERENCES `CampsiteSiteType`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CampsiteBooking` ADD CONSTRAINT `CampsiteBooking_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CampsiteBookingPayment` ADD CONSTRAINT `CampsiteBookingPayment_bookingId_fkey` FOREIGN KEY (`bookingId`) REFERENCES `CampsiteBooking`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CampsiteSiteCalendar` ADD CONSTRAINT `CampsiteSiteCalendar_siteTypeId_fkey` FOREIGN KEY (`siteTypeId`) REFERENCES `CampsiteSiteType`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CampsiteBookingRefund` ADD CONSTRAINT `CampsiteBookingRefund_bookingId_fkey` FOREIGN KEY (`bookingId`) REFERENCES `CampsiteBooking`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CampsiteBookingRefund` ADD CONSTRAINT `CampsiteBookingRefund_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `CampsiteBookingPayment`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CampsiteBookingRefund` ADD CONSTRAINT `CampsiteBookingRefund_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CampsiteBookingRefund` ADD CONSTRAINT `CampsiteBookingRefund_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TourBatch` ADD CONSTRAINT `TourBatch_tourId_fkey` FOREIGN KEY (`tourId`) REFERENCES `Tour`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TourBatchCalendar` ADD CONSTRAINT `TourBatchCalendar_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `TourBatch`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TourBooking` ADD CONSTRAINT `TourBooking_tourId_fkey` FOREIGN KEY (`tourId`) REFERENCES `Tour`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TourBooking` ADD CONSTRAINT `TourBooking_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `TourBatch`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TourBooking` ADD CONSTRAINT `TourBooking_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TourBookingPayment` ADD CONSTRAINT `TourBookingPayment_bookingId_fkey` FOREIGN KEY (`bookingId`) REFERENCES `TourBooking`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TourBookingRefund` ADD CONSTRAINT `TourBookingRefund_bookingId_fkey` FOREIGN KEY (`bookingId`) REFERENCES `TourBooking`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TourBookingRefund` ADD CONSTRAINT `TourBookingRefund_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `TourBookingPayment`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TourBookingRefund` ADD CONSTRAINT `TourBookingRefund_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TourBookingRefund` ADD CONSTRAINT `TourBookingRefund_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Store` ADD CONSTRAINT `Store_ownerPartnerId_fkey` FOREIGN KEY (`ownerPartnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Store` ADD CONSTRAINT `Store_cityId_fkey` FOREIGN KEY (`cityId`) REFERENCES `City`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EnterpriseBookingRequest` ADD CONSTRAINT `EnterpriseBookingRequest_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EnterpriseBookingRequest` ADD CONSTRAINT `EnterpriseBookingRequest_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EnterpriseBookingRequest` ADD CONSTRAINT `EnterpriseBookingRequest_pickupStoreId_fkey` FOREIGN KEY (`pickupStoreId`) REFERENCES `Store`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EnterpriseBookingRequest` ADD CONSTRAINT `EnterpriseBookingRequest_returnStoreId_fkey` FOREIGN KEY (`returnStoreId`) REFERENCES `Store`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StoreOperationLog` ADD CONSTRAINT `StoreOperationLog_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Vehicle` ADD CONSTRAINT `Vehicle_brandModelProfileId_fkey` FOREIGN KEY (`brandModelProfileId`) REFERENCES `BrandModelProfile`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Vehicle` ADD CONSTRAINT `Vehicle_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleCostRecord` ADD CONSTRAINT `VehicleCostRecord_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleOperationRecord` ADD CONSTRAINT `VehicleOperationRecord_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleTransferRecord` ADD CONSTRAINT `VehicleTransferRecord_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `SettlementBatch`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleTransferRecord` ADD CONSTRAINT `VehicleTransferRecord_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleTransferRecord` ADD CONSTRAINT `VehicleTransferRecord_fromStoreId_fkey` FOREIGN KEY (`fromStoreId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleTransferRecord` ADD CONSTRAINT `VehicleTransferRecord_toStoreId_fkey` FOREIGN KEY (`toStoreId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HostingPurchaseApplication` ADD CONSTRAINT `HostingPurchaseApplication_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HostingPurchaseApplication` ADD CONSTRAINT `HostingPurchaseApplication_modelId_fkey` FOREIGN KEY (`modelId`) REFERENCES `HostingVehicleModel`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HostingPurchaseApplication` ADD CONSTRAINT `HostingPurchaseApplication_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HostingOwnerCarApplication` ADD CONSTRAINT `HostingOwnerCarApplication_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HostingOwnerCarApplication` ADD CONSTRAINT `HostingOwnerCarApplication_cityId_fkey` FOREIGN KEY (`cityId`) REFERENCES `City`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HostingOwnerCarApplication` ADD CONSTRAINT `HostingOwnerCarApplication_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HostingOwnerCarApplication` ADD CONSTRAINT `HostingOwnerCarApplication_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HostingVehicleBinding` ADD CONSTRAINT `HostingVehicleBinding_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HostingVehicleBinding` ADD CONSTRAINT `HostingVehicleBinding_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrowdfundingProject` ADD CONSTRAINT `CrowdfundingProject_modelId_fkey` FOREIGN KEY (`modelId`) REFERENCES `CrowdfundingModel`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrowdfundingProject` ADD CONSTRAINT `CrowdfundingProject_initiatorId_fkey` FOREIGN KEY (`initiatorId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrowdfundingProject` ADD CONSTRAINT `CrowdfundingProject_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrowdfundingSubscription` ADD CONSTRAINT `CrowdfundingSubscription_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `CrowdfundingProject`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrowdfundingSubscription` ADD CONSTRAINT `CrowdfundingSubscription_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrowdfundingShareListing` ADD CONSTRAINT `CrowdfundingShareListing_subscriptionId_fkey` FOREIGN KEY (`subscriptionId`) REFERENCES `CrowdfundingSubscription`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrowdfundingShareListing` ADD CONSTRAINT `CrowdfundingShareListing_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `CrowdfundingProject`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrowdfundingShareListing` ADD CONSTRAINT `CrowdfundingShareListing_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrowdfundingShareListing` ADD CONSTRAINT `CrowdfundingShareListing_buyerId_fkey` FOREIGN KEY (`buyerId`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrowdfundingIncomeRecord` ADD CONSTRAINT `CrowdfundingIncomeRecord_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrowdfundingIncomeRecord` ADD CONSTRAINT `CrowdfundingIncomeRecord_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `CrowdfundingProject`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrowdfundingIncomeRecord` ADD CONSTRAINT `CrowdfundingIncomeRecord_listingId_fkey` FOREIGN KEY (`listingId`) REFERENCES `CrowdfundingShareListing`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrowdfundingIncomeWithdrawal` ADD CONSTRAINT `CrowdfundingIncomeWithdrawal_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleFavorite` ADD CONSTRAINT `VehicleFavorite_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleFavorite` ADD CONSTRAINT `VehicleFavorite_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleLock` ADD CONSTRAINT `VehicleLock_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleLock` ADD CONSTRAINT `VehicleLock_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Order` ADD CONSTRAINT `Order_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Order` ADD CONSTRAINT `Order_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Order` ADD CONSTRAINT `Order_pickupStoreId_fkey` FOREIGN KEY (`pickupStoreId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Order` ADD CONSTRAINT `Order_returnStoreId_fkey` FOREIGN KEY (`returnStoreId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MallDeliveryTask` ADD CONSTRAINT `MallDeliveryTask_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `SalesTransactionOrder`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MallDeliveryTask` ADD CONSTRAINT `MallDeliveryTask_assigneeId_fkey` FOREIGN KEY (`assigneeId`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleSalesReservation` ADD CONSTRAINT `VehicleSalesReservation_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleSalesReservation` ADD CONSTRAINT `VehicleSalesReservation_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `SalesTransactionOrder`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleSalesReservation` ADD CONSTRAINT `VehicleSalesReservation_listingId_fkey` FOREIGN KEY (`listingId`) REFERENCES `SalesListing`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesListing` ADD CONSTRAINT `SalesListing_publishedRevisionId_fkey` FOREIGN KEY (`publishedRevisionId`) REFERENCES `SalesListingRevision`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesListing` ADD CONSTRAINT `SalesListing_pendingRevisionId_fkey` FOREIGN KEY (`pendingRevisionId`) REFERENCES `SalesListingRevision`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesListing` ADD CONSTRAINT `SalesListing_currentQuoteId_fkey` FOREIGN KEY (`currentQuoteId`) REFERENCES `SalesListingQuote`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesListingRevision` ADD CONSTRAINT `SalesListingRevision_listingId_fkey` FOREIGN KEY (`listingId`) REFERENCES `SalesListing`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesListingRevision` ADD CONSTRAINT `SalesListingRevision_quoteId_fkey` FOREIGN KEY (`quoteId`) REFERENCES `SalesListingQuote`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesListingQuote` ADD CONSTRAINT `SalesListingQuote_listingId_fkey` FOREIGN KEY (`listingId`) REFERENCES `SalesListing`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsignmentMandate` ADD CONSTRAINT `ConsignmentMandate_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `VehicleSaleApplication`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsignmentSettlementRevision` ADD CONSTRAINT `ConsignmentSettlementRevision_mandateId_fkey` FOREIGN KEY (`mandateId`) REFERENCES `ConsignmentMandate`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesLead` ADD CONSTRAINT `SalesLead_customerIdentityId_fkey` FOREIGN KEY (`customerIdentityId`) REFERENCES `CustomerIdentity`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesLead` ADD CONSTRAINT `SalesLead_inquiryId_fkey` FOREIGN KEY (`inquiryId`) REFERENCES `Inquiry`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesLead` ADD CONSTRAINT `SalesLead_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesLead` ADD CONSTRAINT `SalesLead_assigneeId_fkey` FOREIGN KEY (`assigneeId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesLead` ADD CONSTRAINT `SalesLead_listingId_fkey` FOREIGN KEY (`listingId`) REFERENCES `SalesListing`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleViewingAppointment` ADD CONSTRAINT `VehicleViewingAppointment_slotId_fkey` FOREIGN KEY (`slotId`) REFERENCES `MallViewingSlot`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleViewingAppointment` ADD CONSTRAINT `VehicleViewingAppointment_leadId_fkey` FOREIGN KEY (`leadId`) REFERENCES `SalesLead`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MallViewingSlot` ADD CONSTRAINT `MallViewingSlot_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesTransactionFinancialEvent` ADD CONSTRAINT `SalesTransactionFinancialEvent_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `SalesTransactionOrder`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderStatusLog` ADD CONSTRAINT `OrderStatusLog_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderExtensionRequest` ADD CONSTRAINT `OrderExtensionRequest_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentReport` ADD CONSTRAINT `OrderIncidentReport_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentReport` ADD CONSTRAINT `OrderIncidentReport_followUpTaskId_fkey` FOREIGN KEY (`followUpTaskId`) REFERENCES `FulfillmentTask`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentReport` ADD CONSTRAINT `OrderIncidentReport_operationRecordId_fkey` FOREIGN KEY (`operationRecordId`) REFERENCES `VehicleOperationRecord`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentResolutionLedger` ADD CONSTRAINT `OrderIncidentResolutionLedger_incidentId_fkey` FOREIGN KEY (`incidentId`) REFERENCES `OrderIncidentReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentResolutionLedger` ADD CONSTRAINT `OrderIncidentResolutionLedger_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentResolutionLedger` ADD CONSTRAINT `OrderIncidentResolutionLedger_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentResolutionLedger` ADD CONSTRAINT `OrderIncidentResolutionLedger_operatedById_fkey` FOREIGN KEY (`operatedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Payment` ADD CONSTRAINT `Payment_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentExpenseReview` ADD CONSTRAINT `OrderIncidentExpenseReview_incidentId_fkey` FOREIGN KEY (`incidentId`) REFERENCES `OrderIncidentReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentExpenseReview` ADD CONSTRAINT `OrderIncidentExpenseReview_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentExpenseReview` ADD CONSTRAINT `OrderIncidentExpenseReview_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentExpenseReview` ADD CONSTRAINT `OrderIncidentExpenseReview_operationRecordId_fkey` FOREIGN KEY (`operationRecordId`) REFERENCES `VehicleOperationRecord`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentExpenseReview` ADD CONSTRAINT `OrderIncidentExpenseReview_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentVendorSettlementLedger` ADD CONSTRAINT `OrderIncidentVendorSettlementLedger_expenseId_fkey` FOREIGN KEY (`expenseId`) REFERENCES `OrderIncidentExpenseReview`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentVendorSettlementLedger` ADD CONSTRAINT `OrderIncidentVendorSettlementLedger_incidentId_fkey` FOREIGN KEY (`incidentId`) REFERENCES `OrderIncidentReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentVendorSettlementLedger` ADD CONSTRAINT `OrderIncidentVendorSettlementLedger_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentVendorSettlementLedger` ADD CONSTRAINT `OrderIncidentVendorSettlementLedger_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentVendorSettlementLedger` ADD CONSTRAINT `OrderIncidentVendorSettlementLedger_operationRecordId_fkey` FOREIGN KEY (`operationRecordId`) REFERENCES `VehicleOperationRecord`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderIncidentVendorSettlementLedger` ADD CONSTRAINT `OrderIncidentVendorSettlementLedger_operatedById_fkey` FOREIGN KEY (`operatedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WalletTransaction` ADD CONSTRAINT `WalletTransaction_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WalletFreezeLedger` ADD CONSTRAINT `WalletFreezeLedger_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WalletFreezeLedger` ADD CONSTRAINT `WalletFreezeLedger_operatedById_fkey` FOREIGN KEY (`operatedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PaymentRefund` ADD CONSTRAINT `PaymentRefund_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `Payment`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PaymentRefund` ADD CONSTRAINT `PaymentRefund_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PaymentRefund` ADD CONSTRAINT `PaymentRefund_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PaymentRefund` ADD CONSTRAINT `PaymentRefund_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PaymentRefund` ADD CONSTRAINT `PaymentRefund_walletTransactionId_fkey` FOREIGN KEY (`walletTransactionId`) REFERENCES `WalletTransaction`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BusinessOnlinePayment` ADD CONSTRAINT `BusinessOnlinePayment_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BusinessOnlineRefund` ADD CONSTRAINT `BusinessOnlineRefund_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `BusinessOnlinePayment`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BusinessOnlineRefund` ADD CONSTRAINT `BusinessOnlineRefund_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderGuaranteeLedger` ADD CONSTRAINT `OrderGuaranteeLedger_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderGuaranteeLedger` ADD CONSTRAINT `OrderGuaranteeLedger_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderGuaranteeLedger` ADD CONSTRAINT `OrderGuaranteeLedger_operatedById_fkey` FOREIGN KEY (`operatedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WalletWithdrawal` ADD CONSTRAINT `WalletWithdrawal_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WalletWithdrawal` ADD CONSTRAINT `WalletWithdrawal_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WalletTransfer` ADD CONSTRAINT `WalletTransfer_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WalletTransfer` ADD CONSTRAINT `WalletTransfer_withdrawalId_fkey` FOREIGN KEY (`withdrawalId`) REFERENCES `WalletWithdrawal`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TransferProof` ADD CONSTRAINT `TransferProof_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `Payment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FulfillmentTask` ADD CONSTRAINT `FulfillmentTask_cooperationServiceId_fkey` FOREIGN KEY (`cooperationServiceId`) REFERENCES `CooperationServiceOrder`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FulfillmentTask` ADD CONSTRAINT `FulfillmentTask_serviceWorkOrderId_fkey` FOREIGN KEY (`serviceWorkOrderId`) REFERENCES `ServiceWorkOrder`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FulfillmentTask` ADD CONSTRAINT `FulfillmentTask_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FulfillmentTask` ADD CONSTRAINT `FulfillmentTask_hostingOwnerCarApplicationId_fkey` FOREIGN KEY (`hostingOwnerCarApplicationId`) REFERENCES `HostingOwnerCarApplication`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FulfillmentTask` ADD CONSTRAINT `FulfillmentTask_assigneeId_fkey` FOREIGN KEY (`assigneeId`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FulfillmentTaskLog` ADD CONSTRAINT `FulfillmentTaskLog_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `FulfillmentTask`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FulfillmentTaskCompletionResult` ADD CONSTRAINT `FulfillmentTaskCompletionResult_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `FulfillmentTask`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleAcceptance` ADD CONSTRAINT `VehicleAcceptance_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `FulfillmentTask`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationPartnerAccountBinding` ADD CONSTRAINT `CooperationPartnerAccountBinding_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationPartnerAccountBinding` ADD CONSTRAINT `CooperationPartnerAccountBinding_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationPartnerRole` ADD CONSTRAINT `CooperationPartnerRole_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationSettlementAccount` ADD CONSTRAINT `CooperationSettlementAccount_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationPartnerServiceQuote` ADD CONSTRAINT `CooperationPartnerServiceQuote_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationPartnerServiceQuote` ADD CONSTRAINT `CooperationPartnerServiceQuote_serviceCatalogItemId_fkey` FOREIGN KEY (`serviceCatalogItemId`) REFERENCES `ServiceCatalogItem`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationPartnerServiceQuote` ADD CONSTRAINT `CooperationPartnerServiceQuote_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationServiceInquiryResponse` ADD CONSTRAINT `CooperationServiceInquiryResponse_inquiryId_fkey` FOREIGN KEY (`inquiryId`) REFERENCES `CooperationServiceInquiry`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationServiceInquiryResponse` ADD CONSTRAINT `CooperationServiceInquiryResponse_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationProcurementOrder` ADD CONSTRAINT `CooperationProcurementOrder_workOrderId_fkey` FOREIGN KEY (`workOrderId`) REFERENCES `ServiceWorkOrder`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationProcurementOrder` ADD CONSTRAINT `CooperationProcurementOrder_inquiryId_fkey` FOREIGN KEY (`inquiryId`) REFERENCES `CooperationServiceInquiry`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationProcurementOrder` ADD CONSTRAINT `CooperationProcurementOrder_responseId_fkey` FOREIGN KEY (`responseId`) REFERENCES `CooperationServiceInquiryResponse`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationProcurementOrder` ADD CONSTRAINT `CooperationProcurementOrder_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DistributionChannelCode` ADD CONSTRAINT `DistributionChannelCode_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationResourceBinding` ADD CONSTRAINT `CooperationResourceBinding_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleOperatingAssignment` ADD CONSTRAINT `VehicleOperatingAssignment_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleOperatingAssignment` ADD CONSTRAINT `VehicleOperatingAssignment_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationSupplierProduct` ADD CONSTRAINT `CooperationSupplierProduct_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TourSupplierLine` ADD CONSTRAINT `TourSupplierLine_tourId_fkey` FOREIGN KEY (`tourId`) REFERENCES `Tour`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TourSupplierLine` ADD CONSTRAINT `TourSupplierLine_supplierProductId_fkey` FOREIGN KEY (`supplierProductId`) REFERENCES `CooperationSupplierProduct`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CampsiteSupplierLine` ADD CONSTRAINT `CampsiteSupplierLine_campsiteId_fkey` FOREIGN KEY (`campsiteId`) REFERENCES `Campsite`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CampsiteSupplierLine` ADD CONSTRAINT `CampsiteSupplierLine_supplierProductId_fkey` FOREIGN KEY (`supplierProductId`) REFERENCES `CooperationSupplierProduct`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TourFeeCatalogItem` ADD CONSTRAINT `TourFeeCatalogItem_tourId_fkey` FOREIGN KEY (`tourId`) REFERENCES `Tour`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TourFeeCatalogItem` ADD CONSTRAINT `TourFeeCatalogItem_supplierProductId_fkey` FOREIGN KEY (`supplierProductId`) REFERENCES `CooperationSupplierProduct`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationPartnerStore` ADD CONSTRAINT `CooperationPartnerStore_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationPartnerStore` ADD CONSTRAINT `CooperationPartnerStore_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationServiceOrder` ADD CONSTRAINT `CooperationServiceOrder_signerAccountId_fkey` FOREIGN KEY (`signerAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationServiceOrder` ADD CONSTRAINT `CooperationServiceOrder_assigneeId_fkey` FOREIGN KEY (`assigneeId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationServiceOrder` ADD CONSTRAINT `CooperationServiceOrder_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationServiceOrder` ADD CONSTRAINT `CooperationServiceOrder_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationServiceOrder` ADD CONSTRAINT `CooperationServiceOrder_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationServiceOrder` ADD CONSTRAINT `CooperationServiceOrder_ruleId_fkey` FOREIGN KEY (`ruleId`) REFERENCES `CooperationBusinessRule`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationServiceOrder` ADD CONSTRAINT `CooperationServiceOrder_quoteId_fkey` FOREIGN KEY (`quoteId`) REFERENCES `CooperationPartnerServiceQuote`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationServiceOrder` ADD CONSTRAINT `CooperationServiceOrder_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationServiceOrder` ADD CONSTRAINT `CooperationServiceOrder_workOrderId_fkey` FOREIGN KEY (`workOrderId`) REFERENCES `ServiceWorkOrder`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationPartnerServiceCapability` ADD CONSTRAINT `CooperationPartnerServiceCapability_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationPartnerServiceCapability` ADD CONSTRAINT `CooperationPartnerServiceCapability_serviceCatalogItemId_fkey` FOREIGN KEY (`serviceCatalogItemId`) REFERENCES `ServiceCatalogItem`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationParkingInterval` ADD CONSTRAINT `CooperationParkingInterval_serviceId_fkey` FOREIGN KEY (`serviceId`) REFERENCES `CooperationServiceOrder`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationParkingInterval` ADD CONSTRAINT `CooperationParkingInterval_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationParkingInterval` ADD CONSTRAINT `CooperationParkingInterval_entryTaskId_fkey` FOREIGN KEY (`entryTaskId`) REFERENCES `FulfillmentTask`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationParkingInterval` ADD CONSTRAINT `CooperationParkingInterval_exitTaskId_fkey` FOREIGN KEY (`exitTaskId`) REFERENCES `FulfillmentTask`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationBill` ADD CONSTRAINT `CooperationBill_serviceId_fkey` FOREIGN KEY (`serviceId`) REFERENCES `CooperationServiceOrder`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationBill` ADD CONSTRAINT `CooperationBill_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationBillRequest` ADD CONSTRAINT `CooperationBillRequest_sourceRequestId_fkey` FOREIGN KEY (`sourceRequestId`) REFERENCES `CooperationBillRequest`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CooperationBillRequest` ADD CONSTRAINT `CooperationBillRequest_billId_fkey` FOREIGN KEY (`billId`) REFERENCES `CooperationBill`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleAcceptanceRevision` ADD CONSTRAINT `VehicleAcceptanceRevision_acceptanceId_fkey` FOREIGN KEY (`acceptanceId`) REFERENCES `VehicleAcceptance`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleAcceptanceSignature` ADD CONSTRAINT `VehicleAcceptanceSignature_paperId_fkey` FOREIGN KEY (`paperId`) REFERENCES `VehicleAcceptancePaper`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleAcceptanceSignature` ADD CONSTRAINT `VehicleAcceptanceSignature_acceptanceId_fkey` FOREIGN KEY (`acceptanceId`) REFERENCES `VehicleAcceptance`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VehicleAcceptancePaper` ADD CONSTRAINT `VehicleAcceptancePaper_acceptanceId_fkey` FOREIGN KEY (`acceptanceId`) REFERENCES `VehicleAcceptance`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FileAsset` ADD CONSTRAINT `FileAsset_folderId_fkey` FOREIGN KEY (`folderId`) REFERENCES `MediaAssetFolder`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FileAsset` ADD CONSTRAINT `FileAsset_uploadSessionId_fkey` FOREIGN KEY (`uploadSessionId`) REFERENCES `MediaUploadSession`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FileAssetReference` ADD CONSTRAINT `FileAssetReference_assetId_fkey` FOREIGN KEY (`assetId`) REFERENCES `FileAsset`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Contact` ADD CONSTRAINT `Contact_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AccountAddress` ADD CONSTRAINT `AccountAddress_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `UserCoupon` ADD CONSTRAINT `UserCoupon_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `UserCoupon` ADD CONSTRAINT `UserCoupon_couponId_fkey` FOREIGN KEY (`couponId`) REFERENCES `Coupon`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContentPageBlock` ADD CONSTRAINT `ContentPageBlock_pageKey_fkey` FOREIGN KEY (`pageKey`) REFERENCES `ContentPage`(`key`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContentPageVersion` ADD CONSTRAINT `ContentPageVersion_pageKey_fkey` FOREIGN KEY (`pageKey`) REFERENCES `ContentPage`(`key`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContentPagePublication` ADD CONSTRAINT `ContentPagePublication_pageKey_fkey` FOREIGN KEY (`pageKey`) REFERENCES `ContentPage`(`key`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `NotificationMessage` ADD CONSTRAINT `NotificationMessage_templateId_fkey` FOREIGN KEY (`templateId`) REFERENCES `NotificationTemplate`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `NotificationMessage` ADD CONSTRAINT `NotificationMessage_recipientAccountId_fkey` FOREIGN KEY (`recipientAccountId`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `NotificationMessage` ADD CONSTRAINT `NotificationMessage_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HelpArticle` ADD CONSTRAINT `HelpArticle_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `HelpCategory`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommunityPost` ADD CONSTRAINT `CommunityPost_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommunityComment` ADD CONSTRAINT `CommunityComment_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `CommunityPost`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommunityComment` ADD CONSTRAINT `CommunityComment_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommunityComment` ADD CONSTRAINT `CommunityComment_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommunityComment` ADD CONSTRAINT `CommunityComment_parentId_fkey` FOREIGN KEY (`parentId`) REFERENCES `CommunityComment`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommunityReport` ADD CONSTRAINT `CommunityReport_reporterId_fkey` FOREIGN KEY (`reporterId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommunityReport` ADD CONSTRAINT `CommunityReport_handledById_fkey` FOREIGN KEY (`handledById`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommunityPostLike` ADD CONSTRAINT `CommunityPostLike_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommunityPostLike` ADD CONSTRAINT `CommunityPostLike_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `CommunityPost`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommunityPostFavorite` ADD CONSTRAINT `CommunityPostFavorite_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommunityPostFavorite` ADD CONSTRAINT `CommunityPostFavorite_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `CommunityPost`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShareRecord` ADD CONSTRAINT `ShareRecord_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShareViewLog` ADD CONSTRAINT `ShareViewLog_shareRecordId_fkey` FOREIGN KEY (`shareRecordId`) REFERENCES `ShareRecord`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `InviteRewardRule` ADD CONSTRAINT `InviteRewardRule_couponId_fkey` FOREIGN KEY (`couponId`) REFERENCES `Coupon`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `InviteRewardRecovery` ADD CONSTRAINT `InviteRewardRecovery_rewardLedgerId_fkey` FOREIGN KEY (`rewardLedgerId`) REFERENCES `InviteRewardLedger`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `InviteRewardRecovery` ADD CONSTRAINT `InviteRewardRecovery_walletTransactionId_fkey` FOREIGN KEY (`walletTransactionId`) REFERENCES `WalletTransaction`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommissionPlanScope` ADD CONSTRAINT `CommissionPlanScope_planId_fkey` FOREIGN KEY (`planId`) REFERENCES `CommissionPlan`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommissionAllocation` ADD CONSTRAINT `CommissionAllocation_settlementBatchId_fkey` FOREIGN KEY (`settlementBatchId`) REFERENCES `CommissionSettlementBatch`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommissionSettlementBatch` ADD CONSTRAINT `CommissionSettlementBatch_settlementAccountId_fkey` FOREIGN KEY (`settlementAccountId`) REFERENCES `CooperationSettlementAccount`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupplierSettlement` ADD CONSTRAINT `SupplierSettlement_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `SettlementBatch`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupplierSettlementCredit` ADD CONSTRAINT `SupplierSettlementCredit_settlementId_fkey` FOREIGN KEY (`settlementId`) REFERENCES `SupplierSettlement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupplierSettlementRecovery` ADD CONSTRAINT `SupplierSettlementRecovery_settlementId_fkey` FOREIGN KEY (`settlementId`) REFERENCES `SupplierSettlement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SettlementBatch` ADD CONSTRAINT `SettlementBatch_settlementAccountId_fkey` FOREIGN KEY (`settlementAccountId`) REFERENCES `CooperationSettlementAccount`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceWorkOrder` ADD CONSTRAINT `ServiceWorkOrder_executorDirectoryId_fkey` FOREIGN KEY (`executorDirectoryId`) REFERENCES `ServiceExecutorDirectory`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceWorkOrder` ADD CONSTRAINT `ServiceWorkOrder_incidentReportId_fkey` FOREIGN KEY (`incidentReportId`) REFERENCES `OrderIncidentReport`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceExecutorDirectory` ADD CONSTRAINT `ServiceExecutorDirectory_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceExecutorDirectory` ADD CONSTRAINT `ServiceExecutorDirectory_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CooperationPartner`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceExecutorDirectoryType` ADD CONSTRAINT `ServiceExecutorDirectoryType_executorDirectoryId_fkey` FOREIGN KEY (`executorDirectoryId`) REFERENCES `ServiceExecutorDirectory`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceExecutorDirectoryType` ADD CONSTRAINT `ServiceExecutorDirectoryType_serviceCatalogItemId_fkey` FOREIGN KEY (`serviceCatalogItemId`) REFERENCES `ServiceCatalogItem`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceExecutorDirectoryStore` ADD CONSTRAINT `ServiceExecutorDirectoryStore_executorDirectoryId_fkey` FOREIGN KEY (`executorDirectoryId`) REFERENCES `ServiceExecutorDirectory`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServiceExecutorDirectoryStore` ADD CONSTRAINT `ServiceExecutorDirectoryStore_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RatingReview` ADD CONSTRAINT `RatingReview_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommunityFollow` ADD CONSTRAINT `CommunityFollow_followerId_fkey` FOREIGN KEY (`followerId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommunityFollow` ADD CONSTRAINT `CommunityFollow_followingId_fkey` FOREIGN KEY (`followingId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StaticParkingApplication` ADD CONSTRAINT `StaticParkingApplication_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StaticParkingApplication` ADD CONSTRAINT `StaticParkingApplication_planId_fkey` FOREIGN KEY (`planId`) REFERENCES `StaticParkingPlan`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StaticParkingPayment` ADD CONSTRAINT `StaticParkingPayment_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `StaticParkingApplication`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StaticParkingReview` ADD CONSTRAINT `StaticParkingReview_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `StaticParkingApplication`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StaticParkingRenewal` ADD CONSTRAINT `StaticParkingRenewal_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `StaticParkingApplication`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StaticParkingRefund` ADD CONSTRAINT `StaticParkingRefund_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `StaticParkingApplication`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StaticParkingVehicle` ADD CONSTRAINT `StaticParkingVehicle_libraryVehicleId_fkey` FOREIGN KEY (`libraryVehicleId`) REFERENCES `Vehicle`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StaticParkingVehicle` ADD CONSTRAINT `StaticParkingVehicle_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `StaticParkingApplication`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StaticParkingRecord` ADD CONSTRAINT `StaticParkingRecord_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `StaticParkingVehicle`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StaticParkingRecordUpdate` ADD CONSTRAINT `StaticParkingRecordUpdate_recordId_fkey` FOREIGN KEY (`recordId`) REFERENCES `StaticParkingRecord`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ElectronicContract` ADD CONSTRAINT `ElectronicContract_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `ElectronicContract` ADD CONSTRAINT `ElectronicContract_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `ElectronicContractEvent` ADD CONSTRAINT `ElectronicContractEvent_contractId_fkey` FOREIGN KEY (`contractId`) REFERENCES `ElectronicContract`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION;
