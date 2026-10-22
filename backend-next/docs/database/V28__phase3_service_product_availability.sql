-- Phase 3：服务产品按日可售容量。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS service_product_availability (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  product_id BIGINT NOT NULL,
  available_date DATE NOT NULL,
  capacity INT NOT NULL,
  reserved INT NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'open',
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_availability_product FOREIGN KEY (product_id) REFERENCES service_product(id),
  CONSTRAINT fk_availability_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_availability_capacity CHECK (capacity >= 0 AND reserved >= 0 AND reserved <= capacity),
  CONSTRAINT ck_availability_status CHECK (status IN ('open','closed')),
  UNIQUE KEY uk_product_date (product_id,available_date),
  KEY idx_availability_date (available_date,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='服务产品可售日期与容量';
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2129,'产品可售容量',2010,3,'product-availability','service/product-availability/index','ServiceProductAvailability',1,0,'C','0','0','business:service-product:availability','date','admin',NOW(),'维护服务产品可售日期和容量';
