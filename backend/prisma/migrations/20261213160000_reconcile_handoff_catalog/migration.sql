-- Reuse a unique existing business project for each untouched default.
-- Keep old revisions intact for already-issued orders.
CREATE TEMPORARY TABLE HandoffCatalogMatch AS
SELECT t.code AS templateCode, s.`trigger` AS node, MIN(p.code) AS businessCode
FROM HandoffProject t
JOIN HandoffProjectRevision s ON s.projectCode=t.code AND s.version=t.currentVersion
JOIN HandoffProjectRevision r ON TRIM(r.name) = CASE s.`trigger`
  WHEN 'pickup' THEN '发车'
  WHEN 'return' THEN '收车'
  WHEN 'before_pickup_48h' THEN '车辆查验'
  WHEN 'before_pickup_24h' THEN '清洁整备'
  WHEN 'parking_entry' THEN '停车收费'
  WHEN 'on_occurrence' THEN '特殊清洁'
END
JOIN HandoffProject p ON p.code=r.projectCode AND p.currentVersion=r.version
WHERE t.currentVersion=1 AND s.actorId='system:handoff'
  AND t.code=CONCAT('system_handoff_',s.`trigger`)
  AND r.`trigger`='on_demand' AND (s.`trigger` <> 'parking_entry' OR r.unit='day')
GROUP BY t.code, s.`trigger`
HAVING COUNT(*)=1;

START TRANSACTION;
INSERT INTO HandoffProjectRevision
  (projectCode,version,name,acceptance,unit,`trigger`,externalCents,storeCents,currency,actorId)
SELECT p.code,r.version+1,r.name,r.acceptance,r.unit,m.node,r.externalCents,r.storeCents,r.currency,'system:catalog-reconcile'
FROM HandoffCatalogMatch m
JOIN HandoffProject p ON p.code=m.businessCode
JOIN HandoffProjectRevision r ON r.projectCode=p.code AND r.version=p.currentVersion;

UPDATE HandoffProject p JOIN HandoffCatalogMatch m ON p.code=m.businessCode
SET p.currentVersion=p.currentVersion+1;

UPDATE HandoffProject t JOIN HandoffCatalogMatch m ON t.code=m.templateCode
SET t.active=FALSE;
COMMIT;
DROP TEMPORARY TABLE HandoffCatalogMatch;
