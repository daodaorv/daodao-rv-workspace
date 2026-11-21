-- Explicitly classify only known legacy rental fee types.
-- Commission flags and prices remain unchanged; unknown records stay pending configuration.
UPDATE `ValueFee`
SET `group` = 'protection_service'
WHERE `businessLine` = 'rental' AND `group` IS NULL AND `feeType` = 'insurance';

UPDATE `ValueFee`
SET `group` = 'basic_service'
WHERE `businessLine` = 'rental' AND `group` IS NULL AND `feeType` IN ('store_service', 'cross_store_return', 'cross_city_return');

UPDATE `ValueFee`
SET `group` = 'value_added_service'
WHERE `businessLine` = 'rental' AND `group` IS NULL AND `feeType` IN ('service', 'additional_service', 'rescue');

UPDATE `ValueFee`
SET `group` = 'other_service'
WHERE `businessLine` = 'rental' AND `group` IS NULL AND `feeType` IN ('pet_service', 'black_water_tank', 'child_seat', 'cleaning_service');

UPDATE `ValueFee`
SET `group` = 'accessory_package'
WHERE `businessLine` = 'rental' AND `group` IS NULL AND `feeType` IN ('linen', 'camping_chair', 'camping_equipment');
