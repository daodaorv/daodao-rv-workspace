-- 新系统 Phase 1：车辆主档编辑权限。
SET NAMES utf8mb4;

INSERT INTO sys_menu
  (menu_id, menu_name, parent_id, order_num, path, component, query, route_name,
   is_frame, is_cache, menu_type, visible, status, perms, icon, create_by, create_time, remark)
VALUES
  (2106, '车辆编辑', 2004, 3, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:vehicle:edit', '#', 'admin', NOW(), '编辑未退役车辆基础信息')
ON DUPLICATE KEY UPDATE menu_name=VALUES(menu_name), parent_id=VALUES(parent_id), perms=VALUES(perms), status='0';

INSERT IGNORE INTO sys_role_menu(role_id, menu_id)
SELECT 1, menu_id FROM sys_menu WHERE menu_id = 2106;
