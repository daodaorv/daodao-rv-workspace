-- Phase 5：提现失败后的冻结金额解冻。
-- 仅记录内部失败处理和账本冲正，不调用第三方退款或支付接口。
SET NAMES utf8mb4;

ALTER TABLE customer_withdrawal_request DROP CHECK ck_withdrawal_status;
ALTER TABLE customer_withdrawal_request
  ADD CONSTRAINT ck_withdrawal_status CHECK (status IN ('pending','approved','rejected','paid','failed'));
