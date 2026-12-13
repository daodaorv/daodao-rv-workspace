ALTER TABLE `Account` ADD COLUMN `staffScope` VARCHAR(191) NULL;
CREATE TABLE `StaffStoreBinding` (
  `accountId` VARCHAR(191) NOT NULL,
  `storeId` VARCHAR(191) NOT NULL,
  PRIMARY KEY (`accountId`, `storeId`),
  INDEX `StaffStoreBinding_storeId_idx` (`storeId`),
  CONSTRAINT `StaffStoreBinding_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `StaffStoreBinding_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
ALTER TABLE `Session` ADD COLUMN `currentStoreId` VARCHAR(191) NULL,
  ADD CONSTRAINT `Session_currentStoreId_fkey` FOREIGN KEY (`currentStoreId`) REFERENCES `Store` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
