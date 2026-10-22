-- 新系统 Phase 1：客户、门店、车型、车辆菜单与权限。
-- 执行前置：V1__platform_foundation.sql 与 RuoYi sys_* 初始化 SQL。
-- 该脚本只写入新系统数据库；重复执行不会重复创建菜单或权限。
SET NAMES utf8mb4;

INSERT INTO sys_menu
  (menu_id, menu_name, parent_id, order_num, path, component, query, route_name,
   is_frame, is_cache, menu_type, visible, status, perms, icon, create_by, create_time, remark)
VALUES
  (2000, '业务资源', 0, 1, 'resource', NULL, '', '', 1, 0, 'M', '0', '0', '', 'table', 'admin', NOW(), '新平台业务资源目录'),
  (2001, '客户中心', 2000, 1, 'customer', 'customer/index', '', 'Customer', 1, 0, 'C', '0', '0', 'business:customer:list', 'user', 'admin', NOW(), '客户列表'),
  (2002, '门店管理', 2000, 2, 'store', 'resource/store/index', '', 'Store', 1, 0, 'C', '0', '0', 'business:store:list', 'tree-table', 'admin', NOW(), '门店主档'),
  (2003, '品牌与车型', 2000, 3, 'model', 'resource/model/index', '', 'VehicleModel', 1, 0, 'C', '0', '0', 'business:vehicleModel:list', 'documentation', 'admin', NOW(), '车型主档'),
  (2004, '车辆主档', 2000, 4, 'vehicle', 'resource/vehicle/index', '', 'Vehicle', 1, 0, 'C', '0', '0', 'business:vehicle:list', 'example', 'admin', NOW(), '车辆主档'),
  (2005, '运营日历', 2000, 5, 'vehicle-calendar', 'resource/vehicle-calendar/index', '', 'VehicleCalendar', 1, 0, 'C', '0', '0', 'business:vehicle:list', 'date', 'admin', NOW(), '车辆运营约束'),
  (2006, '租赁订单', 0, 6, 'rental-order', 'order/rental/index', '', 'RentalOrder', 1, 0, 'C', '0', '0', 'business:order:list', 'shopping', 'admin', NOW(), '租赁订单工作台'),
  (2007, '租赁价格', 0, 7, 'rental-price', 'order/rental-price/index', '', 'RentalPrice', 1, 0, 'C', '0', '0', 'business:price:list', 'money', 'admin', NOW(), '租赁价格版本')
ON DUPLICATE KEY UPDATE menu_name=VALUES(menu_name), parent_id=VALUES(parent_id), path=VALUES(path), component=VALUES(component), perms=VALUES(perms), status='0';

INSERT INTO sys_menu
  (menu_id, menu_name, parent_id, order_num, path, component, query, route_name,
   is_frame, is_cache, menu_type, visible, status, perms, icon, create_by, create_time, remark)
VALUES
  (2101, '客户查询', 2001, 1, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:customer:list', '#', 'admin', NOW(), ''),
  (2107, '客户资料编辑', 2001, 2, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:customer:edit', '#', 'admin', NOW(), ''),
  (2102, '门店新增', 2002, 1, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:store:add', '#', 'admin', NOW(), ''),
  (2103, '车型新增', 2003, 1, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:vehicleModel:add', '#', 'admin', NOW(), ''),
  (2104, '车辆新增', 2004, 1, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:vehicle:add', '#', 'admin', NOW(), ''),
  (2105, '车辆状态操作', 2004, 2, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:vehicle:status', '#', 'admin', NOW(), ''),
  (2111, '运营日历新增', 2005, 1, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:vehicle:status', '#', 'admin', NOW(), ''),
  (2112, '运营日历取消', 2005, 2, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:vehicle:status', '#', 'admin', NOW(), '')
  ,(2113, '租赁订单创建', 2006, 1, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:order:add', '#', 'admin', NOW(), ''),
  (2114, '租赁订单取消', 2006, 2, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:order:cancel', '#', 'admin', NOW(), ''),
  (2115, '租赁价格新增', 2007, 1, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:price:add', '#', 'admin', NOW(), ''),
  (2116, '租赁价格状态', 2007, 2, '#', '', '', '', 1, 0, 'F', '0', '0', 'business:price:status', '#', 'admin', NOW(), '')
ON DUPLICATE KEY UPDATE menu_name=VALUES(menu_name), parent_id=VALUES(parent_id), perms=VALUES(perms), status='0';

-- RuoYi 默认管理员角色为 role_id=1。普通角色不在迁移中自动获得写权限。
INSERT IGNORE INTO sys_role_menu(role_id, menu_id)
SELECT 1, menu_id FROM sys_menu WHERE menu_id BETWEEN 2000 AND 2007 OR menu_id BETWEEN 2101 AND 2116;
