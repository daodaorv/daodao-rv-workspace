-- Phase 6：特惠产品、用户侧价格试算和下单扣券事务。
-- 金额以分存储；用户侧接口金额以元返回；不执行真实支付。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS special_offer_product (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  product_code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  price_cents INT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'draft',
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_special_offer_product_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_special_offer_product_price CHECK (price_cents > 0),
  CONSTRAINT ck_special_offer_product_status CHECK (status IN ('draft','active','offline')),
  KEY idx_special_offer_product_status (status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='特惠产品';

CREATE TABLE IF NOT EXISTS special_offer_order (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  order_no VARCHAR(64) NOT NULL UNIQUE,
  account_id BIGINT NOT NULL,
  product_id BIGINT NOT NULL,
  coupon_grant_id BIGINT NULL,
  total_amount_cents INT NOT NULL,
  actual_amount_cents INT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'pending_payment',
  idempotency_key VARCHAR(120) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_special_offer_order_account FOREIGN KEY (account_id) REFERENCES sys_user(user_id),
  CONSTRAINT fk_special_offer_order_product FOREIGN KEY (product_id) REFERENCES special_offer_product(id),
  CONSTRAINT fk_special_offer_order_coupon FOREIGN KEY (coupon_grant_id) REFERENCES coupon_grant(id),
  CONSTRAINT ck_special_offer_order_amount CHECK (actual_amount_cents >= 0 AND actual_amount_cents <= total_amount_cents),
  CONSTRAINT ck_special_offer_order_status CHECK (status IN ('pending_payment','confirmed','cancelled')),
  UNIQUE KEY uk_special_offer_order_idempotency (account_id,idempotency_key),
  KEY idx_special_offer_order_account (account_id,status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='特惠订单';

INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2027,'特惠产品',0,28,'special-offer-products','marketing/special-offer-products/index','SpecialOfferProducts',1,0,'C','0','0','business:special-offer:list','shopping', 'admin',NOW(),'特惠产品和价格维护';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2027;
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2153,'特惠产品维护',2027,1,'#','','',1,0,'F','0','0','business:special-offer:manage','#','admin',NOW(),'特惠产品启停和价格维护';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2153;
