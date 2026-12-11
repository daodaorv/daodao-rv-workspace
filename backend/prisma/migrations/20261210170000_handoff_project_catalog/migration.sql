-- CreateTable
CREATE TABLE `HandoffProject` (
    `code` VARCHAR(64) NOT NULL,
    `currentVersion` INTEGER NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `HandoffProjectRevision` (
    `projectCode` VARCHAR(64) NOT NULL,
    `version` INTEGER NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `acceptance` TEXT NOT NULL,
    `unit` VARCHAR(16) NOT NULL,
    `trigger` VARCHAR(32) NOT NULL,
    `externalCents` INTEGER NOT NULL,
    `storeCents` INTEGER NOT NULL,
    `effectiveAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `actorId` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`projectCode`, `version`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `HandoffProjectRevision` ADD CONSTRAINT `HandoffProjectRevision_projectCode_fkey` FOREIGN KEY (`projectCode`) REFERENCES `HandoffProject`(`code`) ON DELETE RESTRICT ON UPDATE CASCADE;
