-- 费用中心统一使用费用类型主板块。当前未运营数据直接按现有费用板块回填费用类型。
UPDATE `ValueFee`
SET `feeType` = `group`
WHERE `businessLine` = 'rental' AND `group` IS NOT NULL;
