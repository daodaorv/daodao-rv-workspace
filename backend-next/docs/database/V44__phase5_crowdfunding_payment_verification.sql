-- 众筹支付凭证独立核验记录；核验通过不自动完成成交。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS crowdfunding_payment_verification (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  trade_id BIGINT NOT NULL UNIQUE,
  provider VARCHAR(32) NOT NULL,
  external_reference VARCHAR(160) NOT NULL,
  evidence_uri VARCHAR(500) NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'submitted',
  submitted_by BIGINT NOT NULL,
  reviewed_by BIGINT NULL,
  review_reason VARCHAR(500) NULL,
  submitted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  reviewed_at DATETIME(3) NULL,
  CONSTRAINT fk_crowdfunding_payment_trade FOREIGN KEY (trade_id) REFERENCES crowdfunding_trade(id),
  CONSTRAINT fk_crowdfunding_payment_submitter FOREIGN KEY (submitted_by) REFERENCES sys_user(user_id),
  CONSTRAINT fk_crowdfunding_payment_reviewer FOREIGN KEY (reviewed_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_crowdfunding_payment_status CHECK (status IN ('submitted','verified','rejected')),
  UNIQUE KEY uk_crowdfunding_payment_reference (provider,external_reference)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='众筹支付凭证核验';
