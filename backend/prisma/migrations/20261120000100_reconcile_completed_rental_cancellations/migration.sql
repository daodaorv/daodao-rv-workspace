-- Repair historical cancellation snapshots without creating refunds or financial postings.
UPDATE `OrderCancellationSettlement` AS settlement
JOIN (
  SELECT `settlementId`, `orderId`, SUM(`amount`) AS succeededAmount
  FROM `PaymentRefund`
  WHERE `settlementId` IS NOT NULL AND `status` = 'succeeded'
  GROUP BY `settlementId`, `orderId`
) AS refunded ON refunded.`settlementId` = settlement.`id` AND refunded.`orderId` = settlement.`orderId`
SET settlement.`cashRefundStatus` = 'completed',
    settlement.`settlementStatus` = 'completed',
    settlement.`updatedAt` = CURRENT_TIMESTAMP(3)
WHERE settlement.`cashRefundAmount` > 0
  AND refunded.succeededAmount >= settlement.`cashRefundAmount`
  AND (settlement.`cashRefundStatus` <> 'completed' OR settlement.`settlementStatus` <> 'completed');
