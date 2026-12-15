-- A manual edit (including activation/deactivation) creates a new revision.
-- Only undo untouched automatic matches on projects that are still inactive.
START TRANSACTION;
CREATE TEMPORARY TABLE InactiveHandoffMatch AS
SELECT p.code, p.currentVersion, r.`trigger` AS node
FROM HandoffProject p
JOIN HandoffProjectRevision r ON r.projectCode=p.code AND r.version=p.currentVersion
JOIN HandoffProjectRevision prior ON prior.projectCode=p.code AND prior.version=r.version-1
WHERE p.active=FALSE AND r.actorId='system:catalog-reconcile' AND prior.`trigger`='on_demand';

INSERT INTO HandoffProjectRevision
  (projectCode,version,name,acceptance,unit,`trigger`,externalCents,storeCents,currency,actorId)
SELECT r.projectCode,r.version+1,r.name,r.acceptance,r.unit,'on_demand',r.externalCents,r.storeCents,r.currency,'system:catalog-repair'
FROM InactiveHandoffMatch m
JOIN HandoffProjectRevision r ON r.projectCode=m.code AND r.version=m.currentVersion;

UPDATE HandoffProject p JOIN InactiveHandoffMatch m ON m.code=p.code
SET p.currentVersion=m.currentVersion+1;

UPDATE HandoffProject t
JOIN HandoffProjectRevision s ON s.projectCode=t.code AND s.version=t.currentVersion
JOIN InactiveHandoffMatch m ON t.code=CONCAT('system_handoff_',m.node) AND s.`trigger`=m.node
LEFT JOIN (HandoffProject other JOIN HandoffProjectRevision v
           ON v.projectCode=other.code AND v.version=other.currentVersion)
  ON other.active=TRUE AND v.`trigger`=m.node
SET t.active=TRUE
WHERE t.currentVersion=1 AND s.actorId='system:handoff' AND other.code IS NULL;

-- An inactive namesake previously prevented a unique active match.
CREATE TEMPORARY TABLE ActiveHandoffMatch AS
SELECT t.code AS templateCode, s.`trigger` AS node, MIN(CASE WHEN p.active THEN p.code END) AS businessCode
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
WHERE t.active=TRUE AND t.currentVersion=1 AND s.actorId='system:handoff'
  AND t.code=CONCAT('system_handoff_',s.`trigger`)
  AND r.`trigger`='on_demand' AND (s.`trigger` <> 'parking_entry' OR r.unit='day')
GROUP BY t.code, s.`trigger`
HAVING SUM(p.active)=1 AND COUNT(*)>1;

INSERT INTO HandoffProjectRevision
  (projectCode,version,name,acceptance,unit,`trigger`,externalCents,storeCents,currency,actorId)
SELECT p.code,r.version+1,r.name,r.acceptance,r.unit,m.node,r.externalCents,r.storeCents,r.currency,'system:catalog-repair'
FROM ActiveHandoffMatch m
JOIN HandoffProject p ON p.code=m.businessCode
JOIN HandoffProjectRevision r ON r.projectCode=p.code AND r.version=p.currentVersion;

UPDATE HandoffProject p JOIN ActiveHandoffMatch m ON m.businessCode=p.code
SET p.currentVersion=p.currentVersion+1;

UPDATE HandoffProject t JOIN ActiveHandoffMatch m ON m.templateCode=t.code
SET t.active=FALSE;
COMMIT;
DROP TEMPORARY TABLE InactiveHandoffMatch, ActiveHandoffMatch;
