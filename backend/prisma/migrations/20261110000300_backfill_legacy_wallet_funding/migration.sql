-- 将历史钱包收入按明确来源回填为资金批次。
-- 未能识别为分润/邀请奖励的收入统一视为充值本金；历史数据没有奖励快照，禁止推断充值奖励。
INSERT INTO `WalletFundingLot` (
  `id`, `accountId`, `fundingType`, `sourceType`, `sourceId`,
  `originalAmount`, `remainingAmount`, `consumedAmount`, `refundableAmount`,
  `withdrawableAmount`, `status`, `metadata`, `createdAt`, `updatedAt`
)
SELECT
  CONCAT('legacy_', wt.`id`),
  wt.`accountId`,
  CASE
    WHEN UPPER(wt.`source`) LIKE '%COMMISSION%'
      OR UPPER(wt.`source`) LIKE '%INVITE%'
      OR UPPER(wt.`source`) LIKE '%分润%'
      OR UPPER(wt.`source`) LIKE '%邀请%'
    THEN 'commission'
    ELSE 'recharge_principal'
  END,
  'legacy_wallet_transaction',
  wt.`id`,
  wt.`amount`,
  wt.`amount`,
  0,
  CASE
    WHEN UPPER(wt.`source`) LIKE '%COMMISSION%'
      OR UPPER(wt.`source`) LIKE '%INVITE%'
      OR UPPER(wt.`source`) LIKE '%分润%'
      OR UPPER(wt.`source`) LIKE '%邀请%'
    THEN 0 ELSE wt.`amount`
  END,
  CASE
    WHEN UPPER(wt.`source`) LIKE '%COMMISSION%'
      OR UPPER(wt.`source`) LIKE '%INVITE%'
      OR UPPER(wt.`source`) LIKE '%分润%'
      OR UPPER(wt.`source`) LIKE '%邀请%'
    THEN wt.`amount` ELSE 0
  END,
  'active',
  JSON_OBJECT('legacyWalletTransactionId', wt.`id`, 'source', wt.`source`),
  wt.`createdAt`,
  wt.`updatedAt`
FROM `WalletTransaction` wt
WHERE wt.`type` = 'INCOME'
  AND wt.`status` = 'success'
  AND wt.`amount` > 0
  AND NOT EXISTS (
    SELECT 1 FROM `WalletFundingLot` lot
    WHERE lot.`sourceType` = 'legacy_wallet_transaction'
      AND lot.`sourceId` = wt.`id`
  );

INSERT INTO `WalletFundingMovement` (
  `id`, `accountId`, `lotId`, `movementType`, `amount`,
  `relatedType`, `relatedId`, `description`, `createdAt`
)
SELECT
  CONCAT('legacy_credit_', wt.`id`),
  wt.`accountId`,
  CONCAT('legacy_', wt.`id`),
  'credit',
  wt.`amount`,
  'legacy_wallet_transaction',
  wt.`id`,
  CONCAT('历史钱包流水回填：', wt.`description`),
  wt.`createdAt`
FROM `WalletTransaction` wt
WHERE wt.`type` = 'INCOME'
  AND wt.`status` = 'success'
  AND wt.`amount` > 0
  AND NOT EXISTS (
    SELECT 1 FROM `WalletFundingMovement` movement
    WHERE movement.`relatedType` = 'legacy_wallet_transaction'
      AND movement.`relatedId` = wt.`id`
      AND movement.`movementType` = 'credit'
  );
