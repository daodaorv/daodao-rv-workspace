CREATE TABLE `MapKey` (
  `id` VARCHAR(191) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `key` VARCHAR(191) NOT NULL,
  `enabled` BOOLEAN NOT NULL DEFAULT TRUE,
  `status` VARCHAR(191) NOT NULL DEFAULT 'unhealthy',
  `consecutiveFailures` INTEGER NOT NULL DEFAULT 0,
  `errorType` VARCHAR(191) NULL,
  `notifiedErrorType` VARCHAR(191) NULL,
  `lastCheckedAt` DATETIME(3) NULL,
  `lastErrorAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `MapKey_key_key`(`key`),
  INDEX `MapKey_enabled_status_idx`(`enabled`, `status`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
