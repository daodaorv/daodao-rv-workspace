SET NAMES utf8mb4;
INSERT INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2148,'车辆公开档案',2001,5,'vehicle-public-profile','resource/vehicle-public-profile/index','VehiclePublicProfile',1,0,'C','0','0','business:vehicle:public:list','picture','admin',NOW(),'小程序车辆公开展示档案发布与维护'
WHERE NOT EXISTS(SELECT 1 FROM sys_menu WHERE menu_id=2148);
INSERT INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2160,'编辑公开档案',2148,1,'#','','',1,0,'F','0','0','business:vehicle:public:edit','#','admin',NOW(),'维护公开展示字段'
WHERE NOT EXISTS(SELECT 1 FROM sys_menu WHERE menu_id=2160);
INSERT INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2161,'发布公开档案',2148,2,'#','','',1,0,'F','0','0','business:vehicle:public:publish','#','admin',NOW(),'发布或下线车辆公开档案'
WHERE NOT EXISTS(SELECT 1 FROM sys_menu WHERE menu_id=2161);
