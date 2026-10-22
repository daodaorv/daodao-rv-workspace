-- Phase 5：提现外部付款凭证登记。
-- 该表只记录人工核验后的外部付款凭证，不调用银行或第三方支付接口。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS customer_withdrawal_payment (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  withdrawal_id BIGINT NOT NULL UNIQUE,
  channel VARCHAR(32) NOT NULL,
  external_reference VARCHAR(128) NOT NULL,
  proof_url VARCHAR(500) NULL,
  paid_at DATETIME(3) NOT NULL,
  recorded_by BIGINT NOT NULL,
  note VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_withdrawal_payment_request FOREIGN KEY (withdrawal_id) REFERENCES customer_withdrawal_request(id),
  CONSTRAINT fk_withdrawal_payment_recorder FOREIGN KEY (recorded_by) REFERENCES sys_user(user_id),
  UNIQUE KEY uk_withdrawal_payment_reference (channel,external_reference),
  KEY idx_withdrawal_payment_recorded (recorded_by,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='提现外部付款凭证内部登记';
