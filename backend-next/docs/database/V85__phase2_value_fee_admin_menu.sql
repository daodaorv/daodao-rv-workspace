-- Phase 2：统一增值费用目录后台菜单。
SET NAMES utf8mb4;
INSERT INTO sys_menu
  (menu_id, menu_name, parent_id, order_num, path, component, query, route_name,
   is_frame, is_cache, menu_type, visible, status, perms, icon, create_by, create_time, remark)
VALUES
  (2050, '增值费用目录', 2042, 5, 'value-fees', 'finance/value-fees/index', '', 'ValueFees',
   1, 0, 'C', '0', '0', 'business:value-fee:list', 'money', 'admin', NOW(), '保险和租赁附加服务的统一价格目录')
ON DUPLICATE KEY UPDATE menu_name=VALUES(menu_name), parent_id=VALUES(parent_id), order_num=VALUES(order_num), path=VALUES(path), component=VALUES(component), route_name=VALUES(route_name), perms=VALUES(perms), status='0';
INSERT IGNORE INTO sys_menu
  (menu_id, menu_name, parent_id, order_num, path, component, query, route_name,
   is_frame, is_cache, menu_type, visible, status, perms, icon, create_by, create_time, remark)
VALUES
  (2150, '增值费用目录管理', 2050, 1, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:value-fee:manage', '#', 'admin', NOW(), '创建和启停费用目录');
INSERT IGNORE INTO sys_role_menu(role_id, menu_id)
SELECT 1, menu_id FROM sys_menu WHERE menu_id IN (2050, 2150);
