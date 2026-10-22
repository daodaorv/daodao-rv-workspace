SET NAMES utf8mb4;
ALTER TABLE payment_record
  ADD COLUMN payment_channel VARCHAR(32) NULL,
  ADD COLUMN external_reference VARCHAR(128) NULL,
  ADD COLUMN proof_url VARCHAR(500) NULL,
  ADD COLUMN reviewed_by BIGINT NULL,
  ADD COLUMN review_reason VARCHAR(500) NULL,
  ADD COLUMN reviewed_at DATETIME(3) NULL,
  ADD CONSTRAINT fk_payment_reviewer FOREIGN KEY (reviewed_by) REFERENCES sys_user(user_id),
  ADD UNIQUE KEY uk_payment_external_reference (external_reference);
