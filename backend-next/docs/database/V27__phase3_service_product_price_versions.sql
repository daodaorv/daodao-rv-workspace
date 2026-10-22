-- Phase 3：服务产品价格版本及生效区间。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS service_product_price (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  product_id BIGINT NOT NULL,
  version_no INT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  price DECIMAL(18,2) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'draft',
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_product_price_product FOREIGN KEY (product_id) REFERENCES service_product(id),
  CONSTRAINT fk_product_price_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_product_price_dates CHECK (end_date >= start_date),
  CONSTRAINT ck_product_price_value CHECK (price >= 0),
  CONSTRAINT ck_product_price_status CHECK (status IN ('draft','active','offline')),
  UNIQUE KEY uk_product_price_version (product_id,version_no),
  KEY idx_product_price_effective (product_id,start_date,end_date,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='服务产品价格版本';
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2128,'产品价格版本',2010,2,'product-prices','service/product-price/index','ServiceProductPrice',1,0,'C','0','0','business:service-product:price','money','admin',NOW(),'维护服务产品价格生效区间';
