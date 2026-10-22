-- Phase 6：会员套餐、会员订单和退款审核内部台账。
-- paid/refunded/recorded 仅表示内部记录或人工登记，不代表外部渠道真实支付或退款完成。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS membership_package (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  package_code VARCHAR(48) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  description VARCHAR(1000) NULL,
  price DECIMAL(18,2) NOT NULL,
  valid_days INT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'draft',
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_membership_package_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_membership_package_status CHECK (status IN ('draft','active','offline')),
  CONSTRAINT ck_membership_package_amount CHECK (price >= 0 AND valid_days > 0),
  KEY idx_membership_package_status (status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='会员套餐';

CREATE TABLE IF NOT EXISTS membership_order (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  order_no VARCHAR(64) NOT NULL UNIQUE,
  account_id BIGINT NOT NULL,
  package_id BIGINT NOT NULL,
  action_type VARCHAR(16) NOT NULL DEFAULT 'purchase',
  amount DECIMAL(18,2) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'pending_payment',
  started_at DATETIME(3) NULL,
  expires_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_membership_order_account FOREIGN KEY (account_id) REFERENCES sys_user(user_id),
  CONSTRAINT fk_membership_order_package FOREIGN KEY (package_id) REFERENCES membership_package(id),
  CONSTRAINT ck_membership_order_action CHECK (action_type IN ('purchase','renew')),
  CONSTRAINT ck_membership_order_status CHECK (status IN ('pending_payment','paid','refund_requested','refund_approved','refund_rejected','refunded','cancelled')),
  CONSTRAINT ck_membership_order_amount CHECK (amount >= 0),
  KEY idx_membership_order_account (account_id,created_at),
  KEY idx_membership_order_status (status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='会员订单台账';

CREATE TABLE IF NOT EXISTS membership_refund_request (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  refund_no VARCHAR(64) NOT NULL UNIQUE,
  order_id BIGINT NOT NULL,
  amount DECIMAL(18,2) NOT NULL,
  reason VARCHAR(1000) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'requested',
  reviewed_by BIGINT NULL,
  review_reason VARCHAR(1000) NULL,
  external_reference VARCHAR(160) NULL,
  evidence_uri VARCHAR(1000) NULL,
  requested_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  reviewed_at DATETIME(3) NULL,
  recorded_at DATETIME(3) NULL,
  CONSTRAINT fk_membership_refund_order FOREIGN KEY (order_id) REFERENCES membership_order(id),
  CONSTRAINT fk_membership_refund_reviewer FOREIGN KEY (reviewed_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_membership_refund_status CHECK (status IN ('requested','approved','rejected','recorded')),
  CONSTRAINT ck_membership_refund_amount CHECK (amount > 0),
  UNIQUE KEY uk_membership_refund_order (order_id),
  UNIQUE KEY uk_membership_refund_external_reference (external_reference)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='会员退款审核内部台账';

INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2023,'会员运营',0,24,'membership','membership/index','Membership',1,0,'C','0','0','business:membership:list','user','admin',NOW(),'会员套餐、订单和退款审核';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2023;
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2149,'会员运营维护',2023,1,'#','','',1,0,'F','0','0','business:membership:manage','#','admin',NOW(),'维护会员套餐、退款审核和内部登记';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2149;
