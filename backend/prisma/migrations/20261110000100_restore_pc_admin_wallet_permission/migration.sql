-- 平台管理员是全量后台角色，补齐钱包充值与冲正权限；保留原权限快照便于审计。
START TRANSACTION;
INSERT INTO `AdminAuditLog`
  (`id`, `module`, `action`, `targetType`, `targetId`, `reason`, `before`, `after`, `metadata`, `createdAt`)
SELECT CONCAT('pc_admin_wallet_permission_', SHA2(r.roleCode, 256)), 'system', 'system.permissions.restore',
  'role', r.roleCode, '平台管理员缺少钱包充值与冲正权限，按角色定义补齐',
  JSON_OBJECT('permissions', r.permissions),
  JSON_OBJECT('permissions', JSON_ARRAY_APPEND(r.permissions, '$', 'finance.wallet.adjust')),
  JSON_OBJECT('migration', '20261110000100_restore_pc_admin_wallet_permission'), NOW(3)
FROM `AdminRolePermission` r
WHERE r.roleCode = 'pc_admin'
  AND JSON_TYPE(r.permissions) = 'ARRAY'
  AND NOT JSON_CONTAINS(r.permissions, JSON_QUOTE('finance.wallet.adjust'))
  AND NOT EXISTS (
    SELECT 1 FROM `AdminAuditLog` a
    WHERE a.id = CONCAT('pc_admin_wallet_permission_', SHA2(r.roleCode, 256))
  );

UPDATE `AdminRolePermission` r
JOIN `AdminAuditLog` a ON a.id = CONCAT('pc_admin_wallet_permission_', SHA2(r.roleCode, 256))
SET r.permissions = JSON_EXTRACT(a.`after`, '$.permissions'), r.updatedAt = NOW(3)
WHERE r.roleCode = 'pc_admin';
COMMIT;
