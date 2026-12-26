CREATE TABLE `SmsChallenge` (
    `phone` VARCHAR(11) NOT NULL,
    `codeId` CHAR(36) NOT NULL,
    `purpose` VARCHAR(32) NOT NULL,
    `digest` CHAR(64) NULL,
    `sentAt` DATETIME(3) NOT NULL,
    `dayCount` INTEGER NOT NULL,
    `attempts` INTEGER NOT NULL,
    PRIMARY KEY (`phone`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
