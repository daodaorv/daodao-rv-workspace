CREATE TABLE `CustomStaffRole` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(191) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `description` VARCHAR(191) NOT NULL,
  PRIMARY KEY (`id`), UNIQUE KEY `CustomStaffRole_code_key` (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
ALTER TABLE `CustomStaffRole` AUTO_INCREMENT = 10000;
