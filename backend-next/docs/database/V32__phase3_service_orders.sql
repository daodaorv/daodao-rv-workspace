-- Phase 3：统一服务产品订单头、费用快照和领域详情。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS service_order_detail (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  order_id BIGINT NOT NULL,
  product_id BIGINT NOT NULL,
  product_type VARCHAR(24) NOT NULL,
  price_version_id BIGINT NOT NULL,
  service_date DATE NOT NULL,
  quantity INT NOT NULL,
  unit_price_snapshot DECIMAL(18,2) NOT NULL,
  amount_snapshot DECIMAL(18,2) NOT NULL,
  idempotency_key VARCHAR(120) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_service_order_header FOREIGN KEY (order_id) REFERENCES order_header(id),
  CONSTRAINT fk_service_order_product FOREIGN KEY (product_id) REFERENCES service_product(id),
  CONSTRAINT fk_service_order_price FOREIGN KEY (price_version_id) REFERENCES service_product_price(id),
  CONSTRAINT ck_service_order_quantity CHECK (quantity > 0),
  CONSTRAINT ck_service_order_amount CHECK (unit_price_snapshot >= 0 AND amount_snapshot >= 0),
  UNIQUE KEY uk_service_order_order (order_id),
  UNIQUE KEY uk_service_order_idempotency (idempotency_key),
  KEY idx_service_order_product_date (product_id, service_date, created_at),
  KEY idx_service_order_type_status (product_type, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='服务产品订单详情与不可变价格快照';

INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2011,'服务订单',0,11,'service-orders','service/order/index','ServiceOrder',1,0,'C','0','0','business:service-order:list','shopping-cart','admin',NOW(),'营地旅游企业团建订单';
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2133,'服务订单创建',2011,1,'#','','',1,0,'F','0','0','business:service-order:create','#','admin',NOW(),'创建服务产品订单';
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2134,'服务履约完成',2008,5,'#','','',1,0,'F','0','0','business:fulfillment:service-complete','#','admin',NOW(),'完成服务产品履约任务';
