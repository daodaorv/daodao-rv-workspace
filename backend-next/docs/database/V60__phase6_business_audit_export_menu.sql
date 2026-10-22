-- Phase 6：业务审计查询与导出菜单。
SET NAMES utf8mb4;

INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2026,'业务审计',0,27,'audit-events','operations/audit-events/index','AuditEvents',1,0,'C','0','0','business:audit:list','documentation','admin',NOW(),'跨业务域审计事件查询和 CSV 导出';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2026;
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2152,'业务审计导出',2026,1,'#','','',1,0,'F','0','0','business:audit:export','#','admin',NOW(),'导出业务审计 CSV';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2152;
