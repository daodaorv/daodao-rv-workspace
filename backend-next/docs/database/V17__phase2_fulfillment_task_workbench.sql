-- Phase 2：履约任务工作台与受控状态动作。
INSERT INTO sys_menu
  (menu_id, menu_name, parent_id, order_num, path, component, query, route_name, is_frame, is_cache, menu_type, visible, status, perms, icon, create_by, create_time, remark)
SELECT 2008, '履约任务', 0, 8, 'fulfillment-task', 'order/fulfillment/index', '', 'FulfillmentTask', 1, 0, 'C', '0', '0', 'business:fulfillment:list', 'list', 'admin', NOW(), '履约任务工作台'
WHERE NOT EXISTS (SELECT 1 FROM sys_menu WHERE menu_id=2008);
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,query,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark) SELECT 2118,'履约任务接单',2008,1,'#','','','',1,0,'F','0','0','business:fulfillment:claim','#','admin',NOW(),'';
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,query,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark) SELECT 2119,'履约任务开始',2008,2,'#','','','',1,0,'F','0','0','business:fulfillment:start','#','admin',NOW(),'';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id IN (2008,2118,2119);
