-- Phase 3：营地、旅游、企业团建统一服务产品目录。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS service_product (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  product_code VARCHAR(48) NOT NULL,
  product_type VARCHAR(24) NOT NULL,
  name VARCHAR(200) NOT NULL,
  city VARCHAR(80) NOT NULL,
  description VARCHAR(2000) NULL,
  base_price DECIMAL(18,2) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'draft',
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_product_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_product_type CHECK (product_type IN ('campsite','tour','corporate_event')),
  CONSTRAINT ck_product_price CHECK (base_price >= 0),
  CONSTRAINT ck_product_status CHECK (status IN ('draft','active','offline')),
  UNIQUE KEY uk_product_code (product_code),
  KEY idx_product_type_status (product_type,status,city)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='服务产品目录';
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2010,'服务产品',0,10,'service-products','service/product/index','ServiceProduct',1,0,'C','0','0','business:service-product:list','shopping','admin',NOW(),'营地旅游企业团建产品';
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2127,'服务产品维护',2010,1,'#','','',1,0,'F','0','0','business:service-product:manage','#','admin',NOW(),'维护服务产品';
