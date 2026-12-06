CREATE TABLE `VehicleIntake` (
  `id` VARCHAR(191) NOT NULL, `taskId` VARCHAR(191) NOT NULL,
  `scene` VARCHAR(191) NOT NULL, `sourceId` VARCHAR(191) NOT NULL, `attempt` INTEGER NOT NULL DEFAULT 1, `previousIntakeId` VARCHAR(191) NULL, `sourceVersion` INTEGER NULL,
  `storeId` VARCHAR(191) NOT NULL, `signerAccountId` VARCHAR(191) NOT NULL, `vehicleId` VARCHAR(191) NULL,
  `brandModelProfileId` VARCHAR(191) NULL, `partnerId` VARCHAR(191) NULL, `vin` VARCHAR(17) NULL,
  `licensePlate` VARCHAR(191) NULL, `details` JSON NOT NULL, `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
  `receivedAt` DATETIME(3) NULL, `receivedById` VARCHAR(191) NULL, `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL, PRIMARY KEY (`id`), UNIQUE INDEX `VehicleIntake_taskId_key` (`taskId`),
  UNIQUE INDEX `VehicleIntake_previousIntakeId_key` (`previousIntakeId`), UNIQUE INDEX `VehicleIntake_scene_sourceId_attempt_key` (`scene`, `sourceId`, `attempt`),
  INDEX `VehicleIntake_storeId_status_createdAt_idx` (`storeId`, `status`, `createdAt`), INDEX `VehicleIntake_signerAccountId_createdAt_idx` (`signerAccountId`, `createdAt`),
  INDEX `VehicleIntake_vehicleId_createdAt_idx` (`vehicleId`, `createdAt`), INDEX `VehicleIntake_vin_createdAt_idx` (`vin`, `createdAt`),
  CONSTRAINT `VehicleIntake_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `FulfillmentTask`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
ALTER TABLE `Vehicle` ADD COLUMN `intakeVin` VARCHAR(17) NULL, ADD UNIQUE INDEX `Vehicle_intakeVin_key` (`intakeVin`);
