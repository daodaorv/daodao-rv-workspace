-- 客户完整档案第一步：只保存脱敏运营资料，不保存证件原文。
ALTER TABLE customer_profile
    ADD COLUMN contact_name VARCHAR(120) NULL AFTER phone_masked,
    ADD COLUMN contact_phone_masked VARCHAR(32) NULL AFTER contact_name,
    ADD COLUMN address VARCHAR(255) NULL AFTER contact_phone_masked,
    ADD COLUMN identity_status VARCHAR(20) NOT NULL DEFAULT 'unverified' AFTER risk_level,
    ADD COLUMN risk_note VARCHAR(500) NULL AFTER identity_status,
    ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'active' AFTER risk_note;
CREATE INDEX idx_customer_status_risk ON customer_profile (status, risk_level, updated_at);
