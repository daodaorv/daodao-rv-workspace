-- Phase 3：营地预订 PC 运营入口。
SET NAMES utf8mb4;
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2028,'营地预订',0,28,'campsite/bookings','service/campsite-bookings/index','CampsiteBookings',1,0,'C','0','0','business:campsite-booking:list','calendar','admin',NOW(),'营地预订运营工作台';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2028;
