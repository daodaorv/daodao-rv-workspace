-- Phase 2：履约证据审核权限。
SET NAMES utf8mb4;
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,query,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2124,'履约证据审核',2008,7,'#','','','',1,0,'F','0','0','business:fulfillment:evidence:review','#','admin',NOW(),'审核履约现场证据';
