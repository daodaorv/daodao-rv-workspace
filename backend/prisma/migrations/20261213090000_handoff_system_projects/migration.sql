-- Headquarters supplies acceptance criteria and both prices before activation.
INSERT INTO HandoffProject (code, currentVersion, active) VALUES
('system_handoff_before_pickup_48h', 1, FALSE),
('system_handoff_before_pickup_24h', 1, FALSE),
('system_handoff_pickup', 1, FALSE),
('system_handoff_return', 1, FALSE),
('system_handoff_parking_entry', 1, FALSE),
('system_handoff_on_occurrence', 1, FALSE)
ON DUPLICATE KEY UPDATE code = HandoffProject.code;

INSERT INTO HandoffProjectRevision
  (projectCode, version, name, acceptance, unit, `trigger`, externalCents, storeCents, actorId)
SELECT p.code, 1, defaults.name, '', defaults.unit, defaults.node, 0, 0, 'system:handoff'
FROM HandoffProject p
JOIN (
  SELECT 'before_pickup_48h' AS node, '交车前查验' AS name, 'occurrence' AS unit
  UNION ALL
  SELECT 'before_pickup_24h' AS node, '交车前整备' AS name, 'occurrence' AS unit
  UNION ALL
  SELECT 'pickup' AS node, '交车' AS name, 'occurrence' AS unit
  UNION ALL
  SELECT 'return' AS node, '还车验收' AS name, 'occurrence' AS unit
  UNION ALL
  SELECT 'parking_entry' AS node, '停车' AS name, 'day' AS unit
  UNION ALL
  SELECT 'on_occurrence' AS node, '现场追加服务' AS name, 'occurrence' AS unit
) AS defaults ON p.code = CONCAT('system_handoff_', defaults.node)
WHERE p.currentVersion = 1 AND p.active = FALSE
  AND NOT EXISTS (SELECT 1 FROM HandoffProjectRevision r WHERE r.projectCode = p.code);
