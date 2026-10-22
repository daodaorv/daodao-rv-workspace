-- Phase 6：按小程序业务路线重排 PC 管理端菜单。
-- 仅调整新业务菜单的父子关系、顺序和历史乱码名称；保留若依系统管理、监控、工具等平台能力。
SET NAMES utf8mb4;

INSERT INTO sys_menu
  (menu_id, menu_name, parent_id, order_num, path, component, query, route_name,
   is_frame, is_cache, menu_type, visible, status, perms, icon, create_by, create_time, remark)
VALUES
  (2040, '运营管理', 0, 1, 'operations', NULL, '', '', 1, 0, 'M', '0', '0', '', 'dashboard', 'admin', NOW(), '小程序业务运营总入口'),
  (2041, '客户与资源', 0, 2, 'business-resources', NULL, '', '', 1, 0, 'M', '0', '0', '', 'table', 'admin', NOW(), '客户、门店、车型、车辆和媒体'),
  (2042, '租赁与履约', 0, 3, 'rental-fulfillment', NULL, '', '', 1, 0, 'M', '0', '0', '', 'shopping', 'admin', NOW(), '租赁订单到取还车履约'),
  (2043, '服务产品', 0, 4, 'service-business', NULL, '', '', 1, 0, 'M', '0', '0', '', 'shopping-cart', 'admin', NOW(), '营地、旅游、团建和服务订单'),
  (2044, '车主与资产', 0, 5, 'owner-assets', NULL, '', '', 1, 0, 'M', '0', '0', '', 'management', 'admin', NOW(), '托管、静态停放和众筹资产'),
  (2045, '资金与财务', 0, 6, 'finance-business', NULL, '', '', 1, 0, 'M', '0', '0', '', 'money', 'admin', NOW(), '内部资金台账、分润和售后赔付'),
  (2046, '内容与增长', 0, 7, 'content-growth', NULL, '', '', 1, 0, 'M', '0', '0', '', 'guide', 'admin', NOW(), '内容、会员、优惠券、通知和客服')
ON DUPLICATE KEY UPDATE menu_name=VALUES(menu_name), parent_id=VALUES(parent_id), order_num=VALUES(order_num), path=VALUES(path), menu_type='M', visible='0', status='0';

-- 运营工作台和审计属于运营管理。
UPDATE sys_menu SET parent_id=2040, order_num=1 WHERE menu_id=2026;

-- 客户与资源。
UPDATE sys_menu SET parent_id=2041, order_num=1 WHERE menu_id=2000;
UPDATE sys_menu SET parent_id=2041, order_num=2 WHERE menu_id=2031;

-- 租赁与履约。
UPDATE sys_menu SET parent_id=2042, order_num=1 WHERE menu_id=2006;
UPDATE sys_menu SET parent_id=2042, order_num=2 WHERE menu_id=2007;
UPDATE sys_menu SET parent_id=2042, order_num=3 WHERE menu_id=2008;
UPDATE sys_menu SET parent_id=2042, order_num=4 WHERE menu_id=2009;

-- 服务产品。
UPDATE sys_menu SET parent_id=2043, order_num=1 WHERE menu_id=2010;
UPDATE sys_menu SET parent_id=2043, order_num=2 WHERE menu_id=2011;
UPDATE sys_menu SET parent_id=2043, order_num=3 WHERE menu_id=2028;
UPDATE sys_menu SET parent_id=2043, order_num=4 WHERE menu_id=2029;
UPDATE sys_menu SET parent_id=2043, order_num=5 WHERE menu_id=2027;

-- 车主与资产。
UPDATE sys_menu SET parent_id=2044, order_num=1 WHERE menu_id=2012;
UPDATE sys_menu SET parent_id=2044, order_num=2 WHERE menu_id=2013;
UPDATE sys_menu SET parent_id=2044, order_num=3 WHERE menu_id=2014;

-- 资金与财务。
UPDATE sys_menu SET parent_id=2045, order_num=1 WHERE menu_id=2015;
UPDATE sys_menu SET parent_id=2045, order_num=2 WHERE menu_id=2016;
UPDATE sys_menu SET parent_id=2045, order_num=3 WHERE menu_id=2017;
UPDATE sys_menu SET parent_id=2045, order_num=4 WHERE menu_id=2018;
UPDATE sys_menu SET parent_id=2045, order_num=5 WHERE menu_id=2019;

-- 内容与增长。
UPDATE sys_menu SET parent_id=2046, order_num=1 WHERE menu_id=2020;
UPDATE sys_menu SET parent_id=2046, order_num=2 WHERE menu_id=2021;
UPDATE sys_menu SET parent_id=2046, order_num=3 WHERE menu_id=2022;
UPDATE sys_menu SET parent_id=2046, order_num=4 WHERE menu_id=2023;
UPDATE sys_menu SET parent_id=2046, order_num=5 WHERE menu_id=2024;
UPDATE sys_menu SET parent_id=2046, order_num=6 WHERE menu_id=2025;
UPDATE sys_menu SET parent_id=2046, order_num=7 WHERE menu_id=2030;

-- 修正历史菜单主键冲突：V26 和 V80 曾错误复用 2010，导致服务产品与媒体资产互相覆盖。
-- 2010 固定归服务产品，媒体资产迁移到新主键 2031；子权限同步迁移到 2031。
UPDATE sys_menu
SET menu_name='服务产品', parent_id=2043, order_num=1, path='service-products',
    component='service/product/index', route_name='ServiceProduct',
    perms='business:service-product:list', icon='shopping', status='0'
WHERE menu_id=2010;
INSERT INTO sys_menu
  (menu_id, menu_name, parent_id, order_num, path, component, query, route_name,
   is_frame, is_cache, menu_type, visible, status, perms, icon, create_by, create_time, remark)
VALUES
  (2031, '媒体资产', 2041, 2, 'media-assets', 'resource/media-assets/index', '', 'MediaAssets',
   1, 0, 'C', '0', '0', 'business:media:list', 'picture', 'admin', NOW(), '受控媒体资产登记与下架')
ON DUPLICATE KEY UPDATE menu_name=VALUES(menu_name), parent_id=VALUES(parent_id), order_num=VALUES(order_num), path=VALUES(path), component=VALUES(component), route_name=VALUES(route_name), perms=VALUES(perms), icon=VALUES(icon), status='0';
UPDATE sys_menu SET parent_id=2031 WHERE menu_id IN (2117,2118);
UPDATE sys_menu SET menu_name='媒体资产查询' WHERE menu_id=2117;
UPDATE sys_menu SET menu_name='媒体资产管理' WHERE menu_id=2118;

-- 新增分组和业务菜单归属默认管理员；不改变普通角色既有权限范围。
INSERT IGNORE INTO sys_role_menu(role_id, menu_id)
SELECT 1, menu_id FROM sys_menu WHERE menu_id BETWEEN 2040 AND 2046 OR menu_id=2031;
