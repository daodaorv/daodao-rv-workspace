-- MySQL / 交接服务灰度巡检。使用只读账号；不输出车牌或经办人。
-- 未关段是待核查清单，不代表超时或漏关。先查看最早的 100 条。
SELECT id, serviceOrderId, storeId, enteredAt,
       TIMESTAMPDIFF(MINUTE, enteredAt, UTC_TIMESTAMP()) AS openMinutes
FROM HandoffParkingInterval
WHERE exitedAt IS NULL
ORDER BY enteredAt, id LIMIT 100;

-- 逐笔核对计提版本（不含手工收付款）；按分比较，避免正负差额汇总后相互抵消。
SELECT id, lineId, accrualVersion,
       payerDelta + fundingDelta - storeDelta - platformDelta AS differenceCents
FROM HandoffFinanceEntry
WHERE accrualVersion IS NOT NULL
  AND payerDelta + fundingDelta <> storeDelta + platformDelta
ORDER BY createdAt, id LIMIT 100;

-- 到期仍待调度的服务行。短暂积压可能只是扫描间隔，不等于已确认漏派。
SELECT id, serviceOrderId, storeId, dueAt,
       TIMESTAMPDIFF(SECOND, dueAt, UTC_TIMESTAMP(3)) AS overdueSeconds
FROM HandoffServiceLine
WHERE status = 'scheduled' AND dueAt <= UTC_TIMESTAMP(3)
ORDER BY dueAt, id LIMIT 100;

-- 按服务行核查超收/超付：不同凭证的重复登记也可能导致超额。
-- 调价后尚未退款或追回亦可能出现，须核实凭证，不据此自动冲账。
SELECT lineId, SUM(receivedDelta - payerDelta) AS excessReceivedCents,
       SUM(paidDelta - storeDelta) AS excessPaidCents
FROM HandoffFinanceEntry
GROUP BY lineId
HAVING excessReceivedCents > 0 OR excessPaidCents > 0
ORDER BY lineId LIMIT 100;

-- 漏建计划候选：在同一 MySQL 会话先将 @handoff_cutover_utc 设为已批准的 UTC 切换时刻。
-- 未指定时不返回候选。仅覆盖 ready 状态及当前自动项目；不推断历史目录或自动补单。
-- @handoff_pilot_store_id 须与补派进程配置一致：NULL 表示全范围，空串不派单，指定门店只核对同店取还。
SELECT o.id, o.pickupStoreId, o.returnStoreId, o.createdAt
FROM `Order` o
WHERE @handoff_cutover_utc IS NOT NULL AND o.createdAt >= @handoff_cutover_utc
  AND (@handoff_pilot_store_id IS NULL OR (TRIM(@handoff_pilot_store_id) <> ''
       AND o.pickupStoreId = TRIM(@handoff_pilot_store_id) AND o.returnStoreId = TRIM(@handoff_pilot_store_id)))
  AND o.status = 'ready' AND (o.cancellationRequestStatus IS NULL OR o.cancellationRequestStatus <> 'pending')
  AND NOT EXISTS (SELECT 1 FROM HandoffServiceOrder h WHERE h.platformOrderId = o.id)
  AND NOT EXISTS (SELECT 1 FROM CooperationServiceOrder c WHERE c.orderId = o.id)
  AND EXISTS (SELECT 1 FROM HandoffProject p JOIN HandoffProjectRevision r
              ON r.projectCode = p.code AND r.version = p.currentVersion
              WHERE p.active = 1 AND r.`trigger` IN ('before_pickup_48h','before_pickup_24h','pickup','return'))
ORDER BY o.createdAt, o.id LIMIT 100;

-- 同一外部委托是否同时持有多条未释放、未过期的库存锁（含未来档期）。
-- 改期留下已释放的历史锁是正常的，不计入。仅列出异常单据号，不显示车牌。
SELECT orderNo, COUNT(*) AS liveLockCount
FROM VehicleLock
WHERE lockType = 'handoff_external' AND releasedAt IS NULL
  AND expiresAt > UTC_TIMESTAMP() AND orderNo IS NOT NULL
GROUP BY orderNo
HAVING COUNT(*) > 1
ORDER BY liveLockCount DESC, orderNo LIMIT 100;

-- 试点隔离预检：以与平台补派扫描相同的候选集，检查涉及非试点门店的订单。
-- 同会话先设置 @handoff_cutover_utc 和 @handoff_pilot_store_id。未配置时返回 NULL，而不是“0 条”。
-- 非零表示存在应由试点过滤排除的订单（含异店交还），不代表已发生越界派单。
SELECT CASE WHEN @handoff_cutover_utc IS NULL OR NULLIF(TRIM(@handoff_pilot_store_id),'') IS NULL
            THEN NULL ELSE COUNT(*) END AS outsidePilotRecoveryCandidates
FROM `Order` o
WHERE o.createdAt >= @handoff_cutover_utc AND o.status = 'ready'
  AND (o.cancellationRequestStatus IS NULL OR o.cancellationRequestStatus <> 'pending')
  AND (NOT (o.pickupStoreId <=> @handoff_pilot_store_id) OR NOT (o.returnStoreId <=> @handoff_pilot_store_id))
  AND NOT EXISTS (SELECT 1 FROM HandoffServiceOrder h WHERE h.platformOrderId = o.id)
  AND NOT EXISTS (SELECT 1 FROM CooperationServiceOrder c WHERE c.orderId = o.id);
