SET NAMES utf8mb4;
INSERT INTO sys_menu
  (menu_id, menu_name, parent_id, order_num, path, component, query, route_name, is_frame, is_cache, menu_type, visible, status, perms, icon, create_by, create_time, remark)
VALUES
  (2010, '媒体资产', 0, 8, 'media-assets', 'resource/media-assets/index', '', 'MediaAssets', 1, 0, 'C', '0', '0', 'business:media:list', 'picture', 'admin', NOW(), '受控媒体资产登记与下架'),
  (2117, '媒体资产查询', 2010, 1, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:media:list', '#', 'admin', NOW(), ''),
  (2118, '媒体资产管理', 2010, 2, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:media:manage', '#', 'admin', NOW(), '')
ON DUPLICATE KEY UPDATE menu_name=VALUES(menu_name), parent_id=VALUES(parent_id), path=VALUES(path), component=VALUES(component), perms=VALUES(perms), status='0';
INSERT IGNORE INTO sys_role_menu(role_id, menu_id) SELECT 1, menu_id FROM sys_menu WHERE menu_id IN (2010,2117,2118);
