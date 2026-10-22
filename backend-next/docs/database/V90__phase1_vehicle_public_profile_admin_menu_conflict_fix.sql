SET NAMES utf8mb4;

/* V89 originally selected IDs already used by other feature menus. Keep those
   unrelated menus intact and install the public-profile action permissions at
   unused IDs. */
INSERT INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2160,'编辑公开档案',2148,1,'#','','',1,0,'F','0','0','business:vehicle:public:edit','#','admin',NOW(),'维护公开展示字段'
WHERE NOT EXISTS(SELECT 1 FROM sys_menu WHERE menu_id=2160);

INSERT INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2161,'发布公开档案',2148,2,'#','','',1,0,'F','0','0','business:vehicle:public:publish','#','admin',NOW(),'发布或下线车辆公开档案'
WHERE NOT EXISTS(SELECT 1 FROM sys_menu WHERE menu_id=2161);

INSERT IGNORE INTO sys_role_menu(role_id,menu_id)
SELECT 1,menu_id FROM sys_menu WHERE menu_id IN (2148,2160,2161);
