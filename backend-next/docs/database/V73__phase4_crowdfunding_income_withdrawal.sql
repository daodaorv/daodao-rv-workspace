SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS crowdfunding_income_withdrawal (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, withdrawal_no VARCHAR(64) NOT NULL UNIQUE, customer_id BIGINT NOT NULL,
 amount DECIMAL(18,2) NOT NULL, method VARCHAR(24) NOT NULL, account_masked VARCHAR(120) NOT NULL,
 status VARCHAR(24) NOT NULL DEFAULT 'pending', created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 reviewed_by BIGINT NULL, review_reason VARCHAR(500) NULL, reviewed_at DATETIME(3) NULL,
 CONSTRAINT fk_crowdfunding_income_withdrawal_customer FOREIGN KEY (customer_id) REFERENCES customer_profile(id),
 CONSTRAINT fk_crowdfunding_income_withdrawal_reviewer FOREIGN KEY (reviewed_by) REFERENCES sys_user(user_id),
 CONSTRAINT ck_crowdfunding_income_withdrawal_amount CHECK (amount > 0),
 CONSTRAINT ck_crowdfunding_income_withdrawal_status CHECK (status IN ('pending','approved','rejected','paid')),
 KEY idx_crowdfunding_income_withdrawal_customer (customer_id,created_at), KEY idx_crowdfunding_income_withdrawal_status (status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='众筹收益提现内部台账';
