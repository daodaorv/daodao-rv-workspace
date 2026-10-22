-- Phase 5：财务对账批次与提现差异台账。
-- 仅核对内部提现状态、付款凭证和钱包流水，不自动修改资金。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS finance_reconciliation_run (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  run_no VARCHAR(64) NOT NULL UNIQUE,
  status VARCHAR(16) NOT NULL DEFAULT 'completed',
  matched_count INT NOT NULL DEFAULT 0,
  mismatch_count INT NOT NULL DEFAULT 0,
  created_by BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_reconciliation_run_creator FOREIGN KEY (created_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_reconciliation_run_status CHECK (status IN ('completed','has_mismatch'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='财务对账批次';

CREATE TABLE IF NOT EXISTS finance_reconciliation_item (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  run_id BIGINT NOT NULL,
  withdrawal_id BIGINT NOT NULL,
  withdrawal_no VARCHAR(64) NOT NULL,
  expected_status VARCHAR(24) NOT NULL,
  actual_status VARCHAR(24) NOT NULL,
  expected_entry_direction VARCHAR(16) NULL,
  actual_entry_count INT NOT NULL DEFAULT 0,
  payment_record_count INT NOT NULL DEFAULT 0,
  result VARCHAR(16) NOT NULL,
  resolution_status VARCHAR(16) NOT NULL DEFAULT 'open',
  resolution_note VARCHAR(500) NULL,
  resolved_by BIGINT NULL,
  resolved_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_reconciliation_item_run FOREIGN KEY (run_id) REFERENCES finance_reconciliation_run(id),
  CONSTRAINT fk_reconciliation_item_withdrawal FOREIGN KEY (withdrawal_id) REFERENCES customer_withdrawal_request(id),
  CONSTRAINT fk_reconciliation_item_resolver FOREIGN KEY (resolved_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_reconciliation_item_result CHECK (result IN ('matched','mismatch')),
  CONSTRAINT ck_reconciliation_item_resolution CHECK (resolution_status IN ('open','resolved')),
  UNIQUE KEY uk_reconciliation_item_run_withdrawal (run_id,withdrawal_id),
  KEY idx_reconciliation_item_result (run_id,result,resolution_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='财务对账明细与差异处理台账';
