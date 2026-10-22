-- Phase 2：修复履约任务菜单历史写入过程中的字符集污染。
-- 仅更新新系统履约任务菜单名称，不修改路由、权限、角色或业务数据。
SET NAMES utf8mb4;

UPDATE sys_menu SET menu_name='履约任务' WHERE menu_id=2008;
UPDATE sys_menu SET menu_name='履约任务接单' WHERE menu_id=2118;
UPDATE sys_menu SET menu_name='履约任务开始' WHERE menu_id=2119;
UPDATE sys_menu SET menu_name='取车交接完成' WHERE menu_id=2120;
UPDATE sys_menu SET menu_name='还车交接完成' WHERE menu_id=2121;
