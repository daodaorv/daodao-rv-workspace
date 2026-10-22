-- Phase 3：旅游产品领域详情。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS tour_product_detail (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  product_id BIGINT NOT NULL,
  duration_days INT NOT NULL,
  meeting_location VARCHAR(300) NOT NULL,
  max_travelers INT NOT NULL,
  itinerary VARCHAR(5000) NOT NULL,
  inclusions VARCHAR(2000) NULL,
  exclusions VARCHAR(2000) NULL,
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_tour_product FOREIGN KEY (product_id) REFERENCES service_product(id),
  CONSTRAINT fk_tour_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_tour_counts CHECK (duration_days > 0 AND max_travelers > 0),
  UNIQUE KEY uk_tour_product (product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='旅游产品详情';
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2131,'旅游详情',2010,5,'tour-details','service/tour/index','TourDetail',1,0,'C','0','0','business:service-product:tour','#','admin',NOW(),'维护旅游产品领域详情';
