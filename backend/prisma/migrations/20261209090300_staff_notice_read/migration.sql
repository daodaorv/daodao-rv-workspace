CREATE TABLE `StaffNoticeRead` (
  `accountId` VARCHAR(191) NOT NULL,
  `messageId` VARCHAR(191) NOT NULL,
  `readAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`accountId`, `messageId`),
  INDEX `StaffNoticeRead_messageId_idx` (`messageId`),
  CONSTRAINT `StaffNoticeRead_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `StaffNoticeRead_messageId_fkey` FOREIGN KEY (`messageId`) REFERENCES `NotificationMessage` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
