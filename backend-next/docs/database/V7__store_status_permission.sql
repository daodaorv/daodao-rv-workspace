-- 新系统 Phase 1：门店状态动作权限。
SET NAMES utf8mb4;

INSERT INTO sys_menu
  (menu_id, menu_name, parent_id, order_num, path, component, query, route_name,
   is_frame, is_cache, menu_type, visible, status, perms, icon, create_by, create_time, remark)
VALUES
  (2109, '门店状态操作', 2002, 3, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:store:status', '#', 'admin', NOW(), '门店启用与停用')
ON DUPLICATE KEY UPDATE menu_name=VALUES(menu_name), parent_id=VALUES(parent_id), perms=VALUES(perms), status='0';

INSERT IGNORE INTO sys_role_menu(role_id, menu_id)
SELECT 1, menu_id FROM sys_menu WHERE menu_id = 2109;
