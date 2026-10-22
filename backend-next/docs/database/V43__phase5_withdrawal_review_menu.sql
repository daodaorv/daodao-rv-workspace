-- 提现审核权限独立于财务查询权限；审核通过不表示已付款。
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2140,'提现审核',2015,1,'#','','',1,0,'F','0','0','business:finance:review','#','admin',NOW(),'审核提现申请，不代表银行付款';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2140;
