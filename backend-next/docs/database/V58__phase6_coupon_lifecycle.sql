-- Phase 6：优惠券模板、发放、领取和核销生命周期。
-- 金额统一以分存储；真实订单扣减仍需在订单事务中复用本台账的条件核销方法。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS coupon_template (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  coupon_code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  amount_cents INT NOT NULL,
  applicable_products JSON NOT NULL,
  total_quantity INT NULL,
  issued_quantity INT NOT NULL DEFAULT 0,
  valid_from DATETIME(3) NOT NULL,
  valid_to DATETIME(3) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'draft',
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_coupon_template_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_coupon_template_amount CHECK (amount_cents > 0),
  CONSTRAINT ck_coupon_template_quantity CHECK (total_quantity IS NULL OR total_quantity > 0),
  CONSTRAINT ck_coupon_template_dates CHECK (valid_to > valid_from),
  CONSTRAINT ck_coupon_template_status CHECK (status IN ('draft','active','offline','expired')),
  KEY idx_coupon_template_status (status,valid_from,valid_to)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='优惠券模板';

CREATE TABLE IF NOT EXISTS coupon_grant (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  template_id BIGINT NOT NULL,
  account_id BIGINT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'available',
  received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  used_at DATETIME(3) NULL,
  used_order_no VARCHAR(64) NULL,
  CONSTRAINT fk_coupon_grant_template FOREIGN KEY (template_id) REFERENCES coupon_template(id),
  CONSTRAINT fk_coupon_grant_account FOREIGN KEY (account_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_coupon_grant_status CHECK (status IN ('available','used','expired','revoked')),
  UNIQUE KEY uk_coupon_grant_account_template (template_id,account_id),
  KEY idx_coupon_grant_account (account_id,status,received_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='优惠券发放与核销';

INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2024,'优惠券运营',0,25,'coupons','marketing/coupons/index','Coupons',1,0,'C','0','0','business:coupon:list','ticket','admin',NOW(),'优惠券模板、发放和核销';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2024;
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2150,'优惠券运营维护',2024,1,'#','','',1,0,'F','0','0','business:coupon:manage','#','admin',NOW(),'优惠券启停、发放和核销';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2150;
