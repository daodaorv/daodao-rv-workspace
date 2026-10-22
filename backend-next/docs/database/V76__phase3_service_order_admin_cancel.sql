SET NAMES utf8mb4;
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2134,'服务订单取消',2011,2,'#','','',1,0,'F','0','0','business:service-order:manage','#','admin',NOW(),'取消未支付服务订单并释放容量';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2134;
