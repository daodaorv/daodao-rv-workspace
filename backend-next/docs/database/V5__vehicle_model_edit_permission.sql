-- 新系统 Phase 1：品牌与车型编辑权限。
SET NAMES utf8mb4;

INSERT INTO sys_menu
  (menu_id, menu_name, parent_id, order_num, path, component, query, route_name,
   is_frame, is_cache, menu_type, visible, status, perms, icon, create_by, create_time, remark)
VALUES
  (2107, '车型编辑', 2003, 2, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:vehicleModel:edit', '#', 'admin', NOW(), '编辑品牌与车型')
ON DUPLICATE KEY UPDATE menu_name=VALUES(menu_name), parent_id=VALUES(parent_id), perms=VALUES(perms), status='0';

INSERT IGNORE INTO sys_role_menu(role_id, menu_id)
SELECT 1, menu_id FROM sys_menu WHERE menu_id = 2107;
