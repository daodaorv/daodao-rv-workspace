CREATE TABLE `CommunityCommentLike` (
    `id` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `commentId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CommunityCommentLike_accountId_commentId_key` (`accountId`, `commentId`),
    INDEX `CommunityCommentLike_commentId_idx` (`commentId`),
    PRIMARY KEY (`id`),
    CONSTRAINT `CommunityCommentLike_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `CommunityCommentLike_commentId_fkey` FOREIGN KEY (`commentId`) REFERENCES `CommunityComment` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
