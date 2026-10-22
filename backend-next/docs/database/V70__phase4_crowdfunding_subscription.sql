-- Phase 4：众筹用户认购申请。认购申请与持仓、支付和成交严格分离。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS crowdfunding_subscription (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  subscription_no VARCHAR(48) NOT NULL UNIQUE,
  project_id BIGINT NOT NULL,
  customer_id BIGINT NOT NULL,
  client_request_id VARCHAR(80) NOT NULL,
  shares INT NOT NULL,
  unit_price DECIMAL(12,2) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  contact_name VARCHAR(80) NOT NULL,
  contact_phone VARCHAR(32) NOT NULL,
  note VARCHAR(1000) NULL,
  risk_disclosure_version VARCHAR(64) NOT NULL,
  risk_confirmed TINYINT(1) NOT NULL,
  risk_confirm_text VARCHAR(120) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'pending',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_crowdfunding_subscription_project FOREIGN KEY (project_id) REFERENCES crowdfunding_project(id),
  CONSTRAINT fk_crowdfunding_subscription_customer FOREIGN KEY (customer_id) REFERENCES customer_profile(id),
  CONSTRAINT ck_crowdfunding_subscription_shares CHECK (shares > 0),
  CONSTRAINT ck_crowdfunding_subscription_amount CHECK (amount >= 0),
  CONSTRAINT ck_crowdfunding_subscription_status CHECK (status IN ('pending','approved','rejected','cancelled')),
  UNIQUE KEY uk_crowdfunding_subscription_request (customer_id,client_request_id),
  KEY idx_crowdfunding_subscription_project (project_id,status,created_at),
  KEY idx_crowdfunding_subscription_customer (customer_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='众筹用户认购申请';
