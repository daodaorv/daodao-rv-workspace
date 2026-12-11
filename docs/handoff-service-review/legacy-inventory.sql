-- 阶段 1：在已获授权的 MySQL 只读副本执行。同一快照核对各表，避免盘点过程中新增单据引起差异。
-- 只返回数量、分类和最早入场时间，不输出订单号、车牌、联系人或账号。
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY;

SELECT UTC_TIMESTAMP(3) AS observedAtUtc,
       (SELECT COUNT(*) FROM CooperationServiceOrder) AS legacyOrders,
       (SELECT COUNT(*) FROM CooperationBusinessRule) AS legacyRuleVersions,
       (SELECT COUNT(*) FROM CooperationBill) AS legacyBills,
       (SELECT COUNT(*) FROM CooperationParkingInterval) AS legacyParkingIntervals;

-- 保留原始状态，不把“尚未出账”误判为“尚未履约”。这些分组之和应等于 legacyOrders。
SELECT source, status, COUNT(*) AS orderCount
FROM CooperationServiceOrder GROUP BY source, status ORDER BY source, status;

-- 没有开放段时仍返回一行：数量为 0，最早入场时间为 NULL。
SELECT COUNT(*) AS openLegacyIntervals, MIN(enteredAt) AS earliestOpenEntry
FROM CooperationParkingInterval WHERE exitedAt IS NULL;

COMMIT;
