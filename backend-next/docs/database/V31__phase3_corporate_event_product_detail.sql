-- Phase 3：企业团建产品领域详情。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS corporate_event_product_detail (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  product_id BIGINT NOT NULL,
  duration_days INT NOT NULL,
  venue VARCHAR(300) NOT NULL,
  max_attendees INT NOT NULL,
  program VARCHAR(5000) NOT NULL,
  safety_requirement VARCHAR(2000) NULL,
  qualification_requirement VARCHAR(2000) NULL,
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_corporate_event_product FOREIGN KEY (product_id) REFERENCES service_product(id),
  CONSTRAINT fk_corporate_event_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_corporate_event_counts CHECK (duration_days > 0 AND max_attendees > 0),
  UNIQUE KEY uk_corporate_event_product (product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='企业团建产品详情';
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2132,'企业团建详情',2010,6,'corporate-event-details','service/corporate-event/index','CorporateEventDetail',1,0,'C','0','0','business:service-product:corporate-event','#','admin',NOW(),'维护企业团建产品领域详情';
