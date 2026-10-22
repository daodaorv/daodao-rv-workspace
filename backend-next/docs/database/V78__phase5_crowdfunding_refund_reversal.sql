-- Phase 5：众筹退款后的内部持仓/钱包冲正。
-- 仅冲正新平台内部台账，不代表外部退款渠道已完成。
SET NAMES utf8mb4;
ALTER TABLE crowdfunding_refund_request DROP CHECK ck_crowdfunding_refund_status;
ALTER TABLE crowdfunding_refund_request
  ADD CONSTRAINT ck_crowdfunding_refund_status CHECK (status IN ('requested','approved','rejected','recorded','reversed'));
ALTER TABLE crowdfunding_refund_request
  ADD COLUMN reversed_at DATETIME(3) NULL,
  ADD COLUMN reversed_by BIGINT NULL,
  ADD COLUMN reversal_reason VARCHAR(500) NULL,
  ADD CONSTRAINT fk_crowdfunding_refund_reverser FOREIGN KEY (reversed_by) REFERENCES sys_user(user_id);
