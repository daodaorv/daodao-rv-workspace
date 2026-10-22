-- Phase 6：社区评论审核运营入口。
SET NAMES utf8mb4;
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2030,'社区评论',0,30,'community/comments','community/comments/index','CommunityComments',1,0,'C','0','0','business:community-comment:list','message','admin',NOW(),'社区评论隐藏与恢复工作台';
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2138,'社区评论维护',2030,1,'#','','',1,0,'F','0','0','business:community-comment:manage','#','admin',NOW(),'隐藏或恢复社区评论';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id IN (2030,2138);
