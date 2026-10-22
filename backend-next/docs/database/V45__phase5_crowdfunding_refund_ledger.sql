-- Phase 5：众筹退款内部台账；不代表第三方退款或银行资金已经完成。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS crowdfunding_refund_request (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  refund_no VARCHAR(64) NOT NULL UNIQUE,
  trade_id BIGINT NOT NULL UNIQUE,
  amount DECIMAL(18,2) NOT NULL,
  reason VARCHAR(500) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'requested',
  requested_by BIGINT NOT NULL,
  reviewed_by BIGINT NULL,
  review_reason VARCHAR(500) NULL,
  external_reference VARCHAR(160) NULL,
  evidence_uri VARCHAR(500) NULL,
  requested_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  reviewed_at DATETIME(3) NULL,
  recorded_at DATETIME(3) NULL,
  CONSTRAINT fk_crowdfunding_refund_trade FOREIGN KEY (trade_id) REFERENCES crowdfunding_trade(id),
  CONSTRAINT fk_crowdfunding_refund_requester FOREIGN KEY (requested_by) REFERENCES sys_user(user_id),
  CONSTRAINT fk_crowdfunding_refund_reviewer FOREIGN KEY (reviewed_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_crowdfunding_refund_status CHECK (status IN ('requested','approved','rejected','recorded')),
  CONSTRAINT ck_crowdfunding_refund_amount CHECK (amount > 0),
  UNIQUE KEY uk_crowdfunding_refund_external_reference (external_reference)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='众筹退款内部台账';
