-- Preserve the full effective scope of the former broad membership grant once.
-- The audit snapshot is the rollback source and is retained after migration.
START TRANSACTION;
INSERT INTO `AdminAuditLog`
  (`id`, `module`, `action`, `targetType`, `targetId`, `reason`, `before`, `after`, `metadata`, `createdAt`)
SELECT CONCAT('membership_permissions_v2_', SHA2(r.roleCode, 256)), 'membership', 'membership.permissions.migrate',
  'role', r.roleCode, '拆分旧会员管理权限，保留既有合法操作范围',
  JSON_OBJECT('permissions', r.permissions), JSON_OBJECT('permissions', grants.permissions),
  JSON_OBJECT('migration', '20261109000300_membership_action_permissions', 'legacyAction', 'membership.packages.manage'), NOW(3)
FROM `AdminRolePermission` r
JOIN (
  SELECT expanded.roleCode, JSON_ARRAYAGG(expanded.permission) AS permissions
  FROM (
    SELECT DISTINCT legacy.roleCode, item.permission
    FROM `AdminRolePermission` legacy
    JOIN JSON_TABLE(JSON_MERGE_PRESERVE(legacy.permissions, JSON_ARRAY('membership.view', 'membership.benefits.manage', 'membership.entitlements.view', 'membership.entitlements.consume', 'membership.entitlements.freeze', 'membership.entitlements.revoke', 'membership.refunds.create', 'membership.refunds.review', 'membership.growth.adjust')),
      '$[*]' COLUMNS (permission VARCHAR(100) PATH '$')) item
    WHERE legacy.roleType = 'admin' AND JSON_TYPE(legacy.permissions) = 'ARRAY'
      AND JSON_CONTAINS(legacy.permissions, JSON_QUOTE('membership.packages.manage'))
  ) expanded
  GROUP BY expanded.roleCode
) grants ON grants.roleCode = r.roleCode
WHERE NOT EXISTS (SELECT 1 FROM `AdminAuditLog` existing
  WHERE existing.id = CONCAT('membership_permissions_v2_', SHA2(r.roleCode, 256)));
UPDATE `AdminRolePermission` r
JOIN `AdminAuditLog` audit ON audit.id = CONCAT('membership_permissions_v2_', SHA2(r.roleCode, 256))
SET r.permissions = JSON_EXTRACT(audit.`after`, '$.permissions'), r.updatedAt = NOW(3)
WHERE audit.action = 'membership.permissions.migrate'
  AND r.permissions = JSON_EXTRACT(audit.`before`, '$.permissions');
COMMIT;
