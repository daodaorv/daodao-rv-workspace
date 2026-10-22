-- Phase 3：旅游报名 PC 运营入口，复用服务订单查询接口并固定旅游类型。
SET NAMES utf8mb4;
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2029,'旅游报名',0,29,'tour/bookings','service/tour-bookings/index','TourBookings',1,0,'C','0','0','business:tour-booking:list','calendar','admin',NOW(),'旅游报名运营工作台';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2029;
