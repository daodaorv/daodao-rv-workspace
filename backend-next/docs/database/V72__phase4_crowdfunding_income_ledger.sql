-- Phase 4：众筹收益内部记录。该表不代表外部收益到账或监管结算。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS crowdfunding_income_record (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  income_no VARCHAR(64) NOT NULL UNIQUE,
  project_id BIGINT NOT NULL,
  customer_id BIGINT NOT NULL,
  amount DECIMAL(18,2) NOT NULL,
  available_amount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  withdrawn_amount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  pending_withdrawal_amount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  income_type VARCHAR(32) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'recorded',
  description VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_crowdfunding_income_project FOREIGN KEY (project_id) REFERENCES crowdfunding_project(id),
  CONSTRAINT fk_crowdfunding_income_customer FOREIGN KEY (customer_id) REFERENCES customer_profile(id),
  CONSTRAINT ck_crowdfunding_income_amount CHECK (amount > 0),
  CONSTRAINT ck_crowdfunding_income_status CHECK (status IN ('accrued','confirmed','recorded','cancelled')),
  KEY idx_crowdfunding_income_customer (customer_id,created_at),
  KEY idx_crowdfunding_income_project (project_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='众筹收益内部记录';
