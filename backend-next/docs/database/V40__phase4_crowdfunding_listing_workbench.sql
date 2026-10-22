-- 众筹后台挂牌工作台：只允许查看与取消挂牌，不模拟成交或资金到账。
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2138,'众筹挂牌管理',2014,2,'#','','',1,0,'F','0','0','business:crowdfunding:manage','#','admin',NOW(),'查看与取消众筹份额挂牌';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2138;
