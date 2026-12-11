-- Additive only: do not infer new grants from the Cartesian product of legacy roles and stores.
ALTER TABLE `Account` ADD COLUMN `usesScopedRoleGrants` BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE `StaffHeadquartersRoleGrant` (
  `accountId` VARCHAR(191) NOT NULL,
  `roleCode` VARCHAR(191) NOT NULL,
  PRIMARY KEY (`accountId`, `roleCode`),
  FOREIGN KEY (`accountId`) REFERENCES `Account` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

CREATE TABLE `StaffStoreRoleGrant` (
  `accountId` VARCHAR(191) NOT NULL,
  `storeId` VARCHAR(191) NOT NULL,
  `roleCode` VARCHAR(191) NOT NULL,
  PRIMARY KEY (`accountId`, `storeId`, `roleCode`),
  FOREIGN KEY (`accountId`, `storeId`) REFERENCES `StaffStoreBinding` (`accountId`, `storeId`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
