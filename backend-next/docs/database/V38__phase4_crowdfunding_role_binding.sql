-- 为默认管理员角色绑定众筹项目只读与受控维护菜单；普通角色不自动获得权限。
INSERT IGNORE INTO sys_role_menu(role_id, menu_id)
SELECT 1, menu_id FROM sys_menu WHERE menu_id IN (2013,2136);
