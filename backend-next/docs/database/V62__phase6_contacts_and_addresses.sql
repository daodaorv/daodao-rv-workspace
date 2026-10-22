-- Phase 6：账号隔离的常用联系人和收货地址。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS customer_contact (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  account_id BIGINT NOT NULL,
  name VARCHAR(80) NOT NULL,
  phone VARCHAR(32) NOT NULL,
  id_card VARCHAR(40) NULL,
  driver_license_no VARCHAR(40) NULL,
  driver_license_front_asset VARCHAR(80) NULL,
  driver_license_back_asset VARCHAR(80) NULL,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_customer_contact_account FOREIGN KEY (account_id) REFERENCES sys_user(user_id),
  KEY idx_customer_contact_account (account_id,is_default,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户常用联系人';

CREATE TABLE IF NOT EXISTS customer_address (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  account_id BIGINT NOT NULL,
  name VARCHAR(80) NOT NULL,
  phone VARCHAR(32) NOT NULL,
  province VARCHAR(80) NOT NULL,
  city VARCHAR(80) NOT NULL,
  district VARCHAR(80) NOT NULL,
  detail VARCHAR(255) NOT NULL,
  tag VARCHAR(40) NULL,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_customer_address_account FOREIGN KEY (account_id) REFERENCES sys_user(user_id),
  KEY idx_customer_address_account (account_id,is_default,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户收货地址';
