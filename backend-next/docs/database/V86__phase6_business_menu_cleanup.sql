-- Phase 6：收口业务菜单层级，移除新系统不需要的若依示例外链。
-- 仅作用于新管理端开发库；不改业务数据、不删除若依平台管理/监控/工具能力。
SET NAMES utf8mb4;

-- 分润结算属于资金与财务，不应作为根菜单单独暴露。
UPDATE sys_menu
SET parent_id=2045, order_num=6, menu_name='分润结算', visible='0', status='0'
WHERE menu_id=2145;

-- 若依官网是脚手架示例外链，不属于叨叨房车业务菜单，连同角色授权一并移除。
DELETE FROM sys_role_menu WHERE menu_id=4;
DELETE FROM sys_menu WHERE menu_id=4;
