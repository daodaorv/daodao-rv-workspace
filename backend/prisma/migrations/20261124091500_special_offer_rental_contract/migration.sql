CREATE TABLE `SpecialOfferReturnStore` (
    `offerId` VARCHAR(191) NOT NULL,
    `storeId` VARCHAR(191) NOT NULL,
    INDEX `SpecialOfferReturnStore_storeId_idx` (`storeId`),
    PRIMARY KEY (`offerId`, `storeId`),
    CONSTRAINT `SpecialOfferReturnStore_offerId_fkey` FOREIGN KEY (`offerId`) REFERENCES `SpecialOfferProduct`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `SpecialOfferReturnStore_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `Store`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

INSERT INTO `SpecialOfferReturnStore` (`offerId`, `storeId`)
SELECT `id`, `returnStoreId` FROM `SpecialOfferProduct`;

ALTER TABLE `SpecialOfferProduct` DROP FOREIGN KEY `SpecialOfferProduct_returnStoreId_fkey`;
ALTER TABLE `SpecialOfferProduct` DROP COLUMN `returnStoreId`, DROP COLUMN `cancellationPolicy`;

ALTER TABLE `Order` ADD COLUMN `specialOfferId` VARCHAR(191) COLLATE utf8mb4_bin NULL;
UPDATE `Order` AS o JOIN `SpecialOfferProduct` AS s
  ON SUBSTRING_INDEX(SUBSTRING(o.`remarks`, 16), ' ', 1) = s.`id`
  SET o.`specialOfferId` = s.`id`
  WHERE LEFT(o.`remarks`, 15) = '[special-offer]';
CREATE INDEX `Order_specialOfferId_idx` ON `Order`(`specialOfferId`);
ALTER TABLE `Order` ADD CONSTRAINT `Order_specialOfferId_fkey` FOREIGN KEY (`specialOfferId`) REFERENCES `SpecialOfferProduct`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
