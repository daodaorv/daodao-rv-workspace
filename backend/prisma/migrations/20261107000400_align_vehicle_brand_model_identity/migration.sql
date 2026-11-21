-- BrandModelProfile is the authoritative identity and rental base price.
UPDATE `Vehicle` v
JOIN `BrandModelProfile` p ON p.`id` = v.`brandModelProfileId`
SET v.`brand` = p.`brand`, v.`model` = p.`model`, v.`vehicleType` = p.`vehicleType`
WHERE v.`brand` <> p.`brand` OR v.`model` <> p.`model` OR v.`vehicleType` <> p.`vehicleType`;
