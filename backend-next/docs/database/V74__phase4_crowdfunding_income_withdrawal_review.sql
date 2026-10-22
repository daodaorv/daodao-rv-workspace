SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS crowdfunding_income_withdrawal_allocation (
 id BIGINT PRIMARY KEY AUTO_INCREMENT,
 withdrawal_id BIGINT NOT NULL,
 income_record_id BIGINT NOT NULL,
 amount DECIMAL(18,2) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 CONSTRAINT fk_crowdfunding_income_withdrawal_allocation_withdrawal FOREIGN KEY (withdrawal_id) REFERENCES crowdfunding_income_withdrawal(id),
 CONSTRAINT fk_crowdfunding_income_withdrawal_allocation_income FOREIGN KEY (income_record_id) REFERENCES crowdfunding_income_record(id),
 CONSTRAINT uq_crowdfunding_income_withdrawal_allocation UNIQUE (withdrawal_id, income_record_id),
 CONSTRAINT ck_crowdfunding_income_withdrawal_allocation_amount CHECK (amount > 0),
 KEY idx_crowdfunding_income_withdrawal_allocation_income (income_record_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='众筹收益提现冻结来源分摊';

ALTER TABLE crowdfunding_income_withdrawal
  ADD COLUMN payment_channel VARCHAR(32) NULL,
  ADD COLUMN external_reference VARCHAR(128) NULL,
  ADD COLUMN payment_proof_uri VARCHAR(512) NULL,
  ADD COLUMN paid_at DATETIME(3) NULL,
  ADD COLUMN paid_by BIGINT NULL,
  ADD CONSTRAINT fk_crowdfunding_income_withdrawal_payer FOREIGN KEY (paid_by) REFERENCES sys_user(user_id);
