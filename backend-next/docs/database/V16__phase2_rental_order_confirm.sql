-- Phase 2：订单确认后生成唯一取车履约任务。
-- 业务代码通过订单状态条件更新与订单/任务查询保证幂等；数据库唯一键进一步阻止并发重复任务。
ALTER TABLE fulfillment_task ADD UNIQUE KEY uk_fulfillment_order_type (order_id, task_type);
INSERT INTO sys_menu
  (menu_id, menu_name, parent_id, order_num, path, component, query, route_name, is_frame, is_cache, menu_type, visible, status, perms, icon, create_by, create_time, remark)
SELECT 2117, '租赁订单确认', 2006, 3, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:order:confirm', '#', 'admin', NOW(), '确认订单并生成取车履约任务'
WHERE NOT EXISTS (SELECT 1 FROM sys_menu WHERE menu_id=2117);
INSERT IGNORE INTO sys_role_menu(role_id, menu_id) SELECT 1, 2117 FROM sys_role WHERE role_id=1;
