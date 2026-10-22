-- Phase 2：修复业务菜单历史写入过程中的字符集污染。
-- 仅更新新系统业务菜单名称，不修改路由、权限、角色或其他业务数据。
SET NAMES utf8mb4;

UPDATE sys_menu SET menu_name='运营日历' WHERE menu_id=2005;
UPDATE sys_menu SET menu_name='租赁订单' WHERE menu_id=2006;
UPDATE sys_menu SET menu_name='租赁价格' WHERE menu_id=2007;
UPDATE sys_menu SET menu_name='运营日历新增' WHERE menu_id=2111;
UPDATE sys_menu SET menu_name='运营日历取消' WHERE menu_id=2112;
UPDATE sys_menu SET menu_name='租赁订单创建' WHERE menu_id=2113;
UPDATE sys_menu SET menu_name='租赁订单取消' WHERE menu_id=2114;
UPDATE sys_menu SET menu_name='租赁价格新增' WHERE menu_id=2115;
UPDATE sys_menu SET menu_name='租赁价格状态' WHERE menu_id=2116;
