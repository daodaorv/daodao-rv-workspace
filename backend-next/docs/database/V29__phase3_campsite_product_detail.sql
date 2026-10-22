-- Phase 3：营地产品领域详情。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS campsite_product_detail (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  product_id BIGINT NOT NULL,
  address VARCHAR(300) NOT NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  site_count INT NOT NULL,
  max_guests INT NOT NULL,
  amenities VARCHAR(2000) NULL,
  checkin_rule VARCHAR(2000) NULL,
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_campsite_product FOREIGN KEY (product_id) REFERENCES service_product(id),
  CONSTRAINT fk_campsite_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_campsite_counts CHECK (site_count >= 0 AND max_guests >= 0),
  UNIQUE KEY uk_campsite_product (product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='营地产品详情';
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2130,'营地详情',2010,4,'campsite-details','service/campsite/index','CampsiteDetail',1,0,'C','0','0','business:service-product:campsite','#','admin',NOW(),'维护营地产品领域详情';
