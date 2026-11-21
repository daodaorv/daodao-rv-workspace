-- Refuse to remove evidence if this database contains paper submissions or signatures.
CREATE TEMPORARY TABLE `VehicleAcceptanceRemovalGuard` (
    `legacy_count` BIGINT NOT NULL CHECK (`legacy_count` = 0)
);
INSERT INTO `VehicleAcceptanceRemovalGuard` (`legacy_count`)
SELECT (SELECT COUNT(*) FROM `VehicleAcceptancePaper`)
     + (SELECT COUNT(*) FROM `VehicleAcceptanceSignature` WHERE `mode` <> 'online' OR `paperId` IS NOT NULL);
DROP TEMPORARY TABLE `VehicleAcceptanceRemovalGuard`;

ALTER TABLE `VehicleAcceptanceSignature` DROP FOREIGN KEY `VehicleAcceptanceSignature_paperId_fkey`;
ALTER TABLE `VehicleAcceptanceSignature` DROP COLUMN `paperId`;
ALTER TABLE `VehicleAcceptanceSignature` DROP CHECK `VehicleAcceptanceSignature_mode_valid`;
ALTER TABLE `VehicleAcceptanceSignature` DROP COLUMN `mode`;
DROP TABLE `VehicleAcceptancePaper`;
