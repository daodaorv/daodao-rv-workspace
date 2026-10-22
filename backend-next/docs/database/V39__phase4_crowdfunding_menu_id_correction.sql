-- V37 的候选菜单编号已被静态停放占用；使用已核对的空闲编号补齐众筹菜单。
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2014,'众筹资产',0,14,'crowdfunding','crowdfunding/index','Crowdfunding',1,0,'C','0','0','business:crowdfunding:list','money','admin',NOW(),'众筹项目、份额、挂牌和持仓台账';
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2137,'众筹项目维护',2014,1,'#','','',1,0,'F','0','0','business:crowdfunding:manage','#','admin',NOW(),'审核及推进众筹项目状态';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id IN (2014,2137);
